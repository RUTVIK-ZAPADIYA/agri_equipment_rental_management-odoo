import { randomBytes, createHash } from 'node:crypto';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { User } from '../../models/index.js';
import { schemas } from '../../validators/resources.js';
import { env } from '../../config/env.js';
import { emailTransport } from '../../services/email.js';
import { audit } from '../../services/audit.js';
import { atomic } from '../../config/db.js';
import { assert, ApiError } from '../../utils/errors.js';
const identity = z.object({ email: z.email().toLowerCase() }).strict();
const reset = identity.extend({
  code: z.string().regex(/^[\w-]{43}$/),
  password: schemas.users.shape.password,
});
const digest = (code) => createHash('sha256').update(code).digest('hex');
export async function requestRecovery(body) {
  const { email } = identity.parse(body);
  const mailer = emailTransport(),
    code = randomBytes(32).toString('base64url'),
    hash = digest(code);
  const until = new Date(Date.now() + 15 * 60000);
  const user = await User.findOneAndUpdate(
    {
      email,
      active: true,
      deletedAt: null,
      $or: [
        { recoveryUntil: { $exists: false } },
        { recoveryUntil: { $lte: new Date(until.getTime() - 60000) } },
      ],
    },
    [
      {
        $set: {
          recoveryHash: hash,
          recoveryUntil: until,
          recoveryVersion: { $ifNull: ['$tokenVersion', 0] },
        },
      },
    ],
    { updatePipeline: true },
  );
  if (!user) return;
  try {
    const sent = await mailer.sendMail({
      from: { name: env.SMTP_FROM_NAME, address: env.SMTP_FROM_EMAIL },
      to: email,
      subject: 'Reset your AgriDesk password',
      text:
        'Enter this reset code within 15 minutes:\n\n' +
        code +
        '\n\nIf you did not request this, you can ignore this email.',
    });
    assert(sent.accepted?.length, 503, 'Email delivery failed.');
  } catch {
    await User.updateOne(
      { _id: user._id, recoveryHash: hash },
      { $unset: { recoveryHash: 1, recoveryUntil: 1, recoveryVersion: 1 } },
    );
    throw new ApiError(503, 'Recovery email could not be delivered.');
  }
}
export async function resetPassword(req) {
  const { email, code, password } = reset.parse(req.body);
  const filter = {
    email,
    active: true,
    deletedAt: null,
    recoveryHash: digest(code),
    recoveryUntil: { $gt: new Date() },
    $expr: { $eq: ['$recoveryVersion', { $ifNull: ['$tokenVersion', 0] }] },
  };
  assert(await User.exists(filter), 410, 'Reset code is invalid or expired.');
  const passwordHash = await bcrypt.hash(password, 12);
  await atomic(async (session) => {
    const user = await User.findOneAndUpdate(
      { ...filter, recoveryUntil: { $gt: new Date() } },
      {
        $set: { passwordHash },
        $inc: { tokenVersion: 1 },
        $unset: { recoveryHash: 1, recoveryUntil: 1, recoveryVersion: 1 },
      },
      { session },
    );
    assert(user, 410, 'Reset code is invalid or expired.');
    await audit(req, 'password reset', 'users', user, session);
  });
}
