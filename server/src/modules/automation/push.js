import { z } from 'zod';
import { sendNotification } from 'web-push';
import { env } from '../../config/env.js';
import { User } from '../../models/index.js';
import { assert } from '../../utils/errors.js';
import { PushDevice, PushMessage } from './models.js';
import { claim, fail } from './retryManager.js';
const day = 86400000;
const perPerson = 10;
export const pushKey = () =>
  (env.VAPID_PRIVATE_KEY && env.VAPID_PUBLIC_KEY) || null;
// The server calls this address, so only the push services of browsers are accepted.
const services =
  /^(fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com|([\w-]+\.)*push\.apple\.com)$/;
const isService = (value) => {
  const url = URL.parse(value);
  return (
    url?.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    services.test(url.hostname)
  );
};
const secret = (length) =>
  z
    .string()
    .regex(/^[\w-]+={0,2}$/)
    .max(200)
    .refine(
      (value) => Buffer.from(value, 'base64url').length === length,
      'Invalid device key.',
    );
export const deviceSchema = z.object({
  endpoint: z
    .string()
    .max(1000)
    .refine(isService, 'This push service is not supported.'),
  keys: z.object({ p256dh: secret(65), auth: secret(16) }),
});
/** Remembers this browser for the person signed in on it now. */
export async function saveDevice(req) {
  assert(pushKey(), 503, 'Push notifications are not configured.');
  const { endpoint, keys } = deviceSchema.parse(req.body);
  await PushDevice.updateOne(
    { endpoint },
    {
      $set: {
        user: req.user._id,
        tokenVersion: req.user.tokenVersion,
        keys,
        seenAt: new Date(),
      },
    },
    { upsert: true },
  );
  const old = await PushDevice.find({ user: req.user._id })
    .sort({ seenAt: -1 })
    .skip(perPerson)
    .select('_id');
  if (old.length)
    await PushDevice.deleteMany({ _id: { $in: old.map((d) => d._id) } });
  return { registered: true };
}
/** One row per device, queued in the caller's transaction. */
export async function queuePush(notices, session) {
  if (!pushKey()) return;
  const devices = await PushDevice.find({
    user: { $in: notices.map((n) => n.user) },
  }).session(session || null);
  for (const notice of notices)
    for (const device of devices.filter((d) => d.user.equals(notice.user)))
      await PushMessage.updateOne(
        { key: `${notice._id}:${device._id}` },
        {
          $setOnInsert: {
            device: device._id,
            user: notice.user,
            payload: {
              id: String(notice._id),
              title: notice.title,
              message: notice.message,
              path: notice.path,
            },
            nextAt: new Date(),
            expiresAt: new Date(Date.now() + day),
          },
        },
        { upsert: true, session },
      );
}
const viaWeb = (device, payload, seconds) =>
  sendNotification(
    { endpoint: device.endpoint, keys: device.keys },
    JSON.stringify(payload),
    {
      vapidDetails: {
        // Push services want a contact address of the sender.
        subject: env.CLIENT_ORIGIN.startsWith('https://')
          ? env.CLIENT_ORIGIN
          : 'mailto:push@example.com',
        publicKey: env.VAPID_PUBLIC_KEY,
        privateKey: env.VAPID_PRIVATE_KEY,
      },
      TTL: seconds,
      urgency: 'high',
      timeout: 10000,
    },
  );
/** Signing out, a new password or deactivation silences the device as well. */
const signedIn = (device) =>
  User.exists({
    _id: device.user,
    tokenVersion: device.tokenVersion,
    active: true,
    deletedAt: null,
  });
/** Sends what is due. Runs outside every business transaction. */
export async function deliverPush({ limit = 50, send = viaWeb } = {}) {
  if (!pushKey()) return 0;
  await PushMessage.updateMany(
    { status: 'Queued', expiresAt: { $lt: new Date() } },
    { $set: { status: 'Expired' } },
  );
  let handled = 0;
  while (handled < limit) {
    const row = await claim(PushMessage, 'Sending');
    if (!row) break;
    handled += 1;
    const finish = (status) =>
      PushMessage.updateOne(
        { _id: row._id, status: 'Sending', attempts: row.attempts },
        { $set: { status }, $unset: { error: 1, leaseUntil: 1 } },
      );
    const device = await PushDevice.findOne({
      _id: row.device,
      user: row.user,
    });
    if (!device || !(await signedIn(device))) {
      await finish('Skipped');
      continue;
    }
    try {
      const left = Math.max(0, Math.floor((row.expiresAt - Date.now()) / 1000));
      await send(device, row.payload, left);
      await finish('Sent');
    } catch (error) {
      // The browser withdrew this address, or it belongs to other keys.
      const gone = [403, 404, 410].includes(error.statusCode);
      if (gone) await PushDevice.deleteOne({ _id: device._id });
      await fail(row, error, {
        maxAttempts: 5,
        permanent: gone || [400, 413].includes(error.statusCode),
      });
    }
  }
  return handled;
}
