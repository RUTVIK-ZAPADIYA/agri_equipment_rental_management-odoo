import { config } from 'dotenv';
import mongoose from 'mongoose';
import { spawn } from 'node:child_process';
import { mkdir, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import path from 'node:path';
/**
 * Starts the API for development. Allocation, billing and stock use database
 * transactions, which a standalone MongoDB refuses. When the configured server
 * is a standalone one on this computer, this script runs a private replica set
 * instead and fills it once with a copy. The configured database is only read.
 */
const serverRoot = fileURLToPath(new URL('../', import.meta.url));
const directory = path.resolve(
  process.env.LOCAL_DATA_DIR || path.join(serverRoot, '.local-data'),
);
const port = Number(process.env.LOCAL_DATA_PORT || 27029);
const host = `127.0.0.1:${port}`;
const setName = 'agriLocal';
config({ path: path.join(serverRoot, '.env'), quiet: true });
const configured =
  process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/agri_rental';
const isLocal =
  /^mongodb:\/\/(?:[^@/]*@)?(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/|\?|$)/i;
let databaseName;
let localUri;
const connect = (uri, timeout = 5000) =>
  mongoose
    .createConnection(uri, { serverSelectionTimeoutMS: timeout })
    .asPromise();
const hello = (connection) => connection.db.admin().command({ hello: 1 });
const portTaken = () =>
  new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => (socket.destroy(), resolve(true)));
    socket.once('error', () => resolve(false));
  });
async function findMongod() {
  if (process.env.MONGOD_BINARY) return process.env.MONGOD_BINARY;
  if (process.platform !== 'win32') return 'mongod';
  const base = 'C:\\Program Files\\MongoDB\\Server';
  const versions = await readdir(base).catch(() => []);
  const newest = versions.sort((a, b) => parseFloat(b) - parseFloat(a))[0];
  if (!newest)
    throw new Error('mongod.exe was not found. Set MONGOD_BINARY to its path.');
  return path.join(base, newest, 'bin', 'mongod.exe');
}
let mongod;
async function startReplica() {
  if (!(await portTaken())) {
    const binary = await findMongod();
    await mkdir(directory, { recursive: true });
    mongod = spawn(
      binary,
      [
        '--dbpath',
        directory,
        '--bind_ip',
        '127.0.0.1',
        '--port',
        String(port),
        '--replSet',
        setName,
        '--logpath',
        path.join(directory, 'mongod.log'),
        '--logappend',
        '--wiredTigerCacheSizeGB',
        '0.5',
      ],
      { windowsHide: true, stdio: 'ignore' },
    );
  }
  let failure;
  mongod?.once('error', (error) => (failure = error));
  mongod?.once('exit', (code) => {
    failure = new Error(
      `The local database stopped (code ${code}). See ${path.join(directory, 'mongod.log')}.`,
    );
  });
  const until = Date.now() + 60000;
  let direct;
  while (!direct) {
    if (failure) throw failure;
    direct = await connect(
      `mongodb://${host}/admin?directConnection=true`,
      1000,
    ).catch((error) => {
      if (Date.now() > until) throw error;
    });
  }
  try {
    const info = await hello(direct);
    if (!info.setName)
      await direct.db.admin().command({
        replSetInitiate: { _id: setName, members: [{ _id: 0, host }] },
      });
    else if (info.setName !== setName)
      throw new Error(
        `Port ${port} belongs to another MongoDB. Set LOCAL_DATA_PORT to a free port.`,
      );
  } finally {
    await direct.close();
  }
}
/** Copies once. A copy that was interrupted is thrown away and made again. */
async function fill(source) {
  const target = await connect(localUri, 30000);
  const notes = target.useDb('agri_local_setup').collection('state');
  try {
    if (await notes.findOne({ _id: 'copying' })) await target.db.dropDatabase();
    else if ((await target.db.listCollections().toArray()).length) return;
    if (!source)
      throw new Error(
        'The configured MongoDB is not running, so there is nothing to start from.',
      );
    await notes.updateOne(
      { _id: 'copying' },
      { $set: { at: new Date() } },
      { upsert: true },
    );
    let total = 0;
    for (const { name, type } of await source.db.listCollections().toArray()) {
      if (type !== 'collection' || name.startsWith('system.')) continue;
      const to = target.db.collection(name);
      let batch = [];
      // Numbers keep their stored type.
      const rows = source.db
        .collection(name)
        .find({}, { promoteValues: false, promoteLongs: false });
      const flush = async () => {
        if (batch.length) await to.insertMany(batch);
        total += batch.length;
        batch = [];
      };
      for await (const row of rows) {
        batch.push(row);
        if (batch.length === 500) await flush();
      }
      await flush();
      const expected = await source.db.collection(name).countDocuments();
      const copied = await to.countDocuments();
      if (copied < expected)
        throw new Error(`Only ${copied} of ${expected} ${name} were copied.`);
    }
    await notes.deleteOne({ _id: 'copying' });
    console.log(
      `Copied ${total} records into ${directory}. The original database was not changed and is no longer used.`,
    );
  } finally {
    await target.close();
  }
}
async function prepare() {
  if (!isLocal.test(configured)) return configured;
  databaseName =
    new URL(configured.replace(/^mongodb:/, 'http:')).pathname.slice(1) ||
    'test';
  localUri = `mongodb://${host}/${databaseName}?replicaSet=${setName}`;
  const source = await connect(configured).catch(() => null);
  try {
    if (source) {
      const info = await hello(source);
      if (info.setName || info.msg === 'isdbgrid') return configured;
    }
    await startReplica();
    await fill(source);
  } finally {
    await source?.close();
  }
  console.log(`Database: ${databaseName} on ${host} (${directory})`);
  return localUri;
}
let api;
let stopping = false;
/** Lets the database write everything to disk before it ends. */
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  api?.kill();
  if (mongod && mongod.exitCode === null) {
    const ended = new Promise((resolve) => mongod.once('exit', resolve));
    const admin = await connect(
      `mongodb://${host}/admin?directConnection=true`,
      3000,
    ).catch(() => null);
    if (admin)
      await admin.db
        .admin()
        .command({ shutdown: 1, force: true, timeoutSecs: 5 })
        .catch(() => {});
    else mongod.kill();
    const late = setTimeout(() => mongod.kill(), 10000);
    await ended;
    clearTimeout(late);
  }
  process.exit(code);
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
process.on('SIGHUP', () => stop());
try {
  const uri = await prepare();
  if (process.argv.includes('--check')) await stop();
  else if (!stopping) {
    // `--run <file>` runs a script, such as the seeds, on the same database.
    const at = process.argv.indexOf('--run');
    const script =
      at > 0 ? process.argv.slice(at + 1) : ['--watch', 'src/server.js'];
    api = spawn(process.execPath, script, {
      cwd: serverRoot,
      env: { ...process.env, MONGODB_URI: uri },
      stdio: 'inherit',
    });
    api.once('exit', (code) => stop(code ?? 0));
  }
} catch (error) {
  console.error(`Startup failed: ${error.message}`);
  await stop(1);
}
