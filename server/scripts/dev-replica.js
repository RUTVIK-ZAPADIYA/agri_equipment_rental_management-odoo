import mongoose from 'mongoose';
import { config } from 'dotenv';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import net from 'node:net';
const root = fileURLToPath(new URL('../../', import.meta.url));
const directory = path.join(root, 'server', '.local-replica');
const port = 27028;
const host = '127.0.0.1:' + port;
const binary =
  process.env.MONGOD_BINARY ||
  (process.platform === 'win32'
    ? 'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe'
    : 'mongod');
const environment = {
  ...process.env,
  NODE_ENV: 'development',
  PORT: '5001',
  CLIENT_ORIGIN: 'http://127.0.0.1:5174',
  API_PROXY_TARGET: 'http://127.0.0.1:5001',
  MONGODB_URI: 'mongodb://' + host + '/agri_rental?replicaSet=agriDev',
};
const localSettings = config({
  path: path.join(root, 'server', '.env'),
  processEnv: {},
  quiet: true,
}).parsed;
const localOwner =
  process.env.LOCAL_REPLICA_OWNER_EMAIL ||
  localSettings?.LOCAL_REPLICA_OWNER_EMAIL;
if (localOwner) environment.SEED_OWNER_EMAIL = localOwner;
const children = new Set();
function launch(executable, args, cwd = root) {
  const child = spawn(executable, args, {
    cwd,
    env: environment,
    windowsHide: true,
    stdio: 'inherit',
  });
  children.add(child);
  child.once('close', () => children.delete(child));
  return child;
}
function result(child) {
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code) => resolve(code));
  });
}
function stop() {
  for (const child of children) child.kill();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
try {
  await mkdir(directory, { recursive: true });
  await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(port, '127.0.0.1', () => probe.close(resolve));
  });
  const mongo = launch(binary, [
    '--dbpath',
    directory,
    '--bind_ip',
    '127.0.0.1',
    '--port',
    String(port),
    '--replSet',
    'agriDev',
    '--logpath',
    path.join(directory, 'mongod.log'),
    '--wiredTigerCacheSizeGB',
    '0.25',
  ]);
  const stopped = result(mongo).then(() => {
    throw Error('Local MongoDB stopped.');
  });
  const ready = async () => {
    await mongoose.connect(
      'mongodb://' + host + '/admin?directConnection=true',
      { serverSelectionTimeoutMS: 15000 },
    );
    const admin = mongoose.connection.db.admin();
    const info = await admin.command({ hello: 1 });
    if (!info.setName)
      await admin.command({
        replSetInitiate: { _id: 'agriDev', members: [{ _id: 0, host }] },
      });
    await mongoose.disconnect();
    await mongoose.connect(environment.MONGODB_URI);
    await mongoose.disconnect();
  };
  await Promise.race([ready(), stopped]);
  console.log(
    'Development replica ready on ' +
      host +
      '. Using separate data in server/.local-replica.',
  );
  const serverRoot = path.join(root, 'server');
  if (
    await result(
      launch(process.execPath, ['scripts/setup-local.js'], serverRoot),
    )
  )
    throw Error('Local setup failed.');
  if (!process.argv.includes('--check')) {
    const api = launch(process.execPath, ['src/server.js'], serverRoot);
    const web = launch(
      process.execPath,
      [
        path.join(root, 'node_modules/vite/bin/vite.js'),
        '--host',
        '127.0.0.1',
        '--port',
        '5174',
        '--strictPort',
      ],
      path.join(root, 'client'),
    );
    process.exitCode =
      (await Promise.race([result(api), result(web), stopped])) ?? 0;
  }
} finally {
  await mongoose.disconnect();
  stop();
}
