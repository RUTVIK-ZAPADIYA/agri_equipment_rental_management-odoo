import bcrypt from 'bcrypt';
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { User } from '../../models/index.js';
import { env } from '../../config/env.js';
import { ApiError, assert } from '../../utils/errors.js';
import { audit } from '../../services/audit.js';
import { endSessions } from '../farmer/sessions.js';
import { emailTransport, sendLoginOtp } from '../../services/email.js';
import { PasswordReset } from './password-reset-model.js';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const digest = (token, code) =>
  createHmac('sha256', env.JWT_SECRET)
    .update(`agri-password-reset:${token}:${code}`)
    .digest('hex');
const invalid = () =>
  new ApiError(
    410,
    'This reset code expired or was already used. Request a new code.',
  );
const windowMs = 15 * 60000;
// Same rule as sign-in. Older accounts have no status, or not the exact text.
const approved = { registrationStatus: { $ne: 'Pending Approval' } };

export async function forgotPassword({ email }) {
  emailTransport();
  const now = new Date();
  const challengeId = randomBytes(32).toString('base64url');
  const response = {
    challengeId,
    expiresAt: new Date(now.getTime() + env.OTP_EXPIRES_MINUTES * 60000),
    resendAvailableAt: new Date(now.getTime() + env.OTP_RESEND_SECONDS * 1000),
    message:
      'If this email belongs to an active account, a password reset code will arrive shortly.',
  };
  const user = await User.findOne({
    email,
    active: true,
    deletedAt: null,
    ...approved,
  });
  if (!user) return response;
  const previous = await PasswordReset.findOne({ user: user._id });
  const sameWindow = previous && now - previous.windowStartedAt < windowMs;
  if (
    previous &&
    (now - previous.lastSentAt < env.OTP_RESEND_SECONDS * 1000 ||
      (sameWindow &&
        (previous.sendCount >= 5 || previous.attempts >= env.OTP_MAX_ATTEMPTS)))
  )
    return response;
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  const payload = {
    user: user._id,
    email: user.email,
    tokenVersion: user.tokenVersion,
    tokenHash: hash(challengeId),
    codeHash: digest(challengeId, code),
    state: 'sending',
    attempts: sameWindow ? previous.attempts : 0,
    expiresAt: response.expiresAt,
    credentialVerifiedAt: now,
    lastSentAt: now,
    windowStartedAt: sameWindow ? previous.windowStartedAt : now,
    sendCount: sameWindow ? previous.sendCount + 1 : 1,
    purgeAt: new Date(now.getTime() + 86400000),
  };
  let reset;
  try {
    reset = previous
      ? await PasswordReset.findOneAndUpdate(
          {
            _id: previous._id,
            tokenHash: previous.tokenHash,
            updatedAt: previous.updatedAt,
          },
          { $set: payload },
          { returnDocument: 'after', runValidators: true },
        )
      : await PasswordReset.create(payload);
  } catch (error) {
    if (error.code === 11000) return response;
    throw error;
  }
  if (!reset) return response;
  // Respond before SMTP delivery so provider latency does not reveal accounts.
  setImmediate(() => {
    deliverReset(reset, payload.tokenHash, user.email, code).catch(() => {
      console.warn('Password reset email delivery could not be completed.');
    });
  });
  return response;
}

async function deliverReset(reset, tokenHash, email, code) {
  try {
    await sendLoginOtp(email, code, 'password reset');
    await PasswordReset.updateOne(
      { _id: reset._id, tokenHash, state: 'sending' },
      { $set: { state: 'issued' } },
    );
  } catch {
    await PasswordReset.updateOne(
      { _id: reset._id, tokenHash, state: 'sending' },
      { $set: { state: 'failed' }, $unset: { codeHash: 1 } },
    );
  }
}

export async function resetPassword(req, { challengeId, otp, password }) {
  const reset = await PasswordReset.findOneAndUpdate(
    {
      tokenHash: hash(challengeId),
      state: 'issued',
      expiresAt: { $gt: new Date() },
      attempts: { $lt: env.OTP_MAX_ATTEMPTS },
    },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  ).select('+codeHash');
  if (!reset) throw invalid();
  assert(
    reset.codeHash &&
      timingSafeEqual(
        Buffer.from(reset.codeHash, 'hex'),
        Buffer.from(digest(challengeId, otp), 'hex'),
      ),
    422,
    'The reset code is incorrect.',
  );
  const passwordHash = await bcrypt.hash(password, 12);
  const consumed = await PasswordReset.findOneAndUpdate(
    {
      _id: reset._id,
      tokenHash: reset.tokenHash,
      state: 'issued',
      expiresAt: { $gt: new Date() },
    },
    { $set: { state: 'consumed' }, $unset: { codeHash: 1 } },
  );
  if (!consumed) throw invalid();
  // The version comparison makes concurrent submissions single-use and revokes sessions.
  const user = await User.findOneAndUpdate(
    {
      _id: reset.user,
      email: reset.email,
      tokenVersion: reset.tokenVersion,
      active: true,
      deletedAt: null,
      ...approved,
    },
    { $set: { passwordHash }, $inc: { tokenVersion: 1 } },
  );
  if (!user) throw invalid();
  if (user.farmer) await endSessions(user.farmer);
  await audit(req, 'password reset', 'users', user);
  try {
    await sendLoginOtp(reset.email, '', 'password changed');
  } catch {
    console.warn(
      'Password reset succeeded, but the confirmation email could not be delivered.',
    );
  }
  return {
    message: 'Your password has been reset. Sign in with your new password.',
  };
}
