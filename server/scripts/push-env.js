import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { generateVAPIDKeys } from 'web-push';
/** Adds the key pair for push notifications. Existing keys are never replaced. */
export async function ensurePushEnv(
  path = new URL('../.env', import.meta.url),
) {
  const content = await readFile(path, 'utf8');
  const line = /^[ \t]*(?:export[ \t]+)?VAPID_(?:PUBLIC|PRIVATE)_KEY[ \t]*=/;
  const kept = content.split('\n').filter((l) => !line.test(l));
  // Only lines without a value make room for new keys.
  if (content.split('\n').some((l) => line.test(l) && l.split('=')[1].trim()))
    return false;
  const { publicKey, privateKey } = generateVAPIDKeys();
  await writeFile(
    path,
    `${kept.join('\n').trimEnd()}\n\n# Push notifications. Changing these keys signs every device out of notifications until it opens the portal again.\nVAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${privateKey}\n`,
    { mode: 0o600 },
  );
  return true;
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  console.log(
    (await ensurePushEnv())
      ? 'Added push notification keys to server/.env. Restart the server to use them.'
      : 'server/.env already has push notification keys; nothing was changed.',
  );
