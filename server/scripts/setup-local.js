import { randomBytes } from 'node:crypto';
import { access, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ensureEmailEnv } from './email-env.js';
import { ensurePushEnv } from './push-env.js';
const envPath = new URL('../.env', import.meta.url);
let exists = true;
try {
  await access(envPath);
} catch {
  exists = false;
}
if (!exists) {
  const content = [
    'NODE_ENV=development',
    'PORT=5000',
    'MONGODB_URI=mongodb://127.0.0.1:27017/agri_rental',
    `JWT_SECRET=${randomBytes(48).toString('hex')}`,
    'CLIENT_ORIGIN=http://127.0.0.1:5173',
    'JWT_EXPIRES_IN=8h',
    'SEED_OWNER_EMAIL=owner@example.com',
    `SEED_OWNER_PASSWORD=AgriDesk-${randomBytes(16).toString('hex')}`,
    'CLOUDINARY_CLOUD_NAME=',
    'CLOUDINARY_API_KEY=',
    'CLOUDINARY_API_SECRET=',
    '',
  ].join('\n');
  await writeFile(envPath, content, { flag: 'wx', mode: 0o600 });
  console.log(
    'Created server/.env with random secrets. Read that local file for your initial owner credentials.',
  );
} else
  console.log(
    'Using existing server/.env; configuration and credentials were preserved.',
  );
await ensureEmailEnv(envPath);
await ensurePushEnv(envPath);
const child = spawn(
  process.execPath,
  ['scripts/dev.js', '--run', 'src/seed.js'],
  {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    windowsHide: true,
    stdio: 'inherit',
  },
);
child.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on('close', (code) => {
  process.exitCode = code ?? 1;
});
