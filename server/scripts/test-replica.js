import { spawn } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import net from 'node:net';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
const serverRoot = fileURLToPath(new URL('../', import.meta.url));
const testRoot = path.resolve(serverRoot, '.test-data');
const directory = path.resolve(testRoot, randomUUID());
if (!directory.startsWith(testRoot + path.sep))
  throw new Error('Invalid test directory.');
const binary =
  process.env.MONGOD_BINARY ||
  (process.platform === 'win32'
    ? 'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe'
    : 'mongod');
const port = await new Promise((resolve, reject) => {
  const probe = net.createServer();
  probe.on('error', reject);
  probe.listen(0, '127.0.0.1', () => {
    const p = probe.address().port;
    probe.close(() => resolve(p));
  });
});
await mkdir(directory, { recursive: true });
const mongo = spawn(
  binary,
  [
    '--dbpath',
    directory,
    '--bind_ip',
    '127.0.0.1',
    '--port',
    String(port),
    '--replSet',
    'agriTest',
    '--logpath',
    path.join(directory, 'mongod.log'),
    '--wiredTigerCacheSizeGB',
    '0.25',
  ],
  { windowsHide: true, stdio: 'ignore' },
);
let startupError;
mongo.on('error', (error) => {
  startupError = error;
});
try {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (startupError) throw startupError;
    try {
      await mongoose.connect(
        `mongodb://127.0.0.1:${port}/admin?directConnection=true`,
        { serverSelectionTimeoutMS: 500 },
      );
      break;
    } catch {
      if (attempt === 29) throw new Error('Test MongoDB did not start.');
    }
  }
  await mongoose.connection.db.admin().command({
    replSetInitiate: {
      _id: 'agriTest',
      members: [{ _id: 0, host: `127.0.0.1:${port}` }],
    },
  });
  await mongoose.disconnect();
  const uri = `mongodb://127.0.0.1:${port}/agri_test_replica_${process.pid}?replicaSet=agriTest`;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 30000 });
  await mongoose.disconnect();
  console.log(
    'Running integration suite against an isolated MongoDB replica set.',
  );
  const child = spawn(
    process.execPath,
    [
      '--experimental-vm-modules',
      '../node_modules/jest/bin/jest.js',
      '--runInBand',
      ...process.argv.slice(2),
    ],
    {
      cwd: serverRoot,
      env: {
        ...process.env,
        AGRI_TEST_MONGODB_URI: uri,
        AGRI_EXPECT_TRANSACTIONS: 'true',
      },
      windowsHide: true,
      stdio: 'inherit',
    },
  );
  process.exitCode = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => resolve(code ?? 1));
  });
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
  if (mongo.exitCode === null && !startupError) {
    const stopped = new Promise((resolve) => mongo.once('close', resolve));
    mongo.kill();
    await stopped;
  }
  await rm(directory, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 250,
  });
}
