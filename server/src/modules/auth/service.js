import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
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
import { emailTransport, sendLoginOtp } from '../../services/email.js';
import { LoginChallenge } from './model.js';
const dummyHash = bcrypt.hashSync('unusable-account-password', 12);
const tokenHash = (token) => createHash('sha256').update(token).digest('hex');
const otpHash = (token, otp) =>
  createHmac('sha256', env.JWT_SECRET)
    .update(`agri-login-otp:${token}:${otp}`)
    .digest('hex');
const invalid = () =>
  new ApiError(
    410,
    'This verification request expired or was already used. Sign in again.',
  );
const maxChallengeAgeMs = 15 * 60000;
async function challengeUser(challenge) {
  const user = await User.findOne({
    _id: challenge.user,
    email: challenge.email,
    tokenVersion: challenge.tokenVersion,
    active: true,
    deletedAt: null,
  });
  assert(user, 410, 'Your account changed. Sign in again.');
  return user;
}
async function issueChallenge(user, previous, resend = false) {
  emailTransport();
  const now = new Date();
  if (previous) {
    assert(
      previous.state === 'consumed' ||
        now - previous.lastSentAt >= env.OTP_RESEND_SECONDS * 1000,
      429,
      'Please wait before requesting another code.',
    );
    assert(
      now - previous.windowStartedAt >= maxChallengeAgeMs ||
        previous.sendCount < 5,
      429,
      'Too many verification emails. Try again in 15 minutes.',
    );
  }
  const challengeId = randomBytes(32).toString('base64url');
  const otp = String(randomInt(0, 1000000)).padStart(6, '0');
  const sameWindow =
    previous && now - previous.windowStartedAt < maxChallengeAgeMs;
  const payload = {
    user: user._id,
    tokenHash: tokenHash(challengeId),
    codeHash: otpHash(challengeId, otp),
    email: user.email,
    tokenVersion: user.tokenVersion,
    state: 'sending',
    attempts: resend ? previous.attempts : 0,
    expiresAt: new Date(now.getTime() + env.OTP_EXPIRES_MINUTES * 60000),
    credentialVerifiedAt: resend ? previous.credentialVerifiedAt : now,
    lastSentAt: now,
    windowStartedAt: sameWindow ? previous.windowStartedAt : now,
    sendCount: sameWindow ? previous.sendCount + 1 : 1,
    purgeAt: new Date(now.getTime() + 24 * 3600000),
  };
  let challenge;
  try {
    challenge = previous
      ? await LoginChallenge.findOneAndUpdate(
          {
            _id: previous._id,
            updatedAt: previous.updatedAt,
            state: previous.state,
            tokenHash: previous.tokenHash,
          },
          { $set: payload },
          { returnDocument: 'after', runValidators: true },
        )
      : await LoginChallenge.create(payload);
  } catch (error) {
    if (error.code === 11000)
      throw new ApiError(
        429,
        'A verification request is already in progress. Please wait.',
      );
    throw error;
  }
  assert(challenge, 409, 'The verification request changed. Sign in again.');
  try {
    await sendLoginOtp(user.email, otp);
  } catch (error) {
    await LoginChallenge.updateOne(
      { _id: challenge._id, tokenHash: payload.tokenHash, state: 'sending' },
      { $set: { state: 'failed' }, $unset: { codeHash: 1 } },
    );
    throw error;
  }
  const issued = await LoginChallenge.updateOne(
    { _id: challenge._id, tokenHash: payload.tokenHash, state: 'sending' },
    { $set: { state: 'issued' } },
  );
  assert(
    issued.modifiedCount === 1,
    409,
    'The verification request changed. Sign in again.',
  );
  return {
    requiresOtp: true,
    challengeId,
    expiresAt: payload.expiresAt,
    resendAvailableAt: new Date(now.getTime() + env.OTP_RESEND_SECONDS * 1000),
    message: 'A verification code was sent to your registered email address.',
  };
}
export async function requestSignIn(credentials) {
  const user = await User.findOne({
    email: credentials.email,
    deletedAt: null,
  }).select('+passwordHash');
  const valid = await bcrypt.compare(
    credentials.password,
    user?.passwordHash || dummyHash,
  );
  assert(user && valid, 401, 'Email or password is incorrect.');
  assert(
    user.active,
    403,
    user.registrationStatus === 'Pending Approval'
      ? 'Your registration is awaiting approval from the business owner.'
      : 'Your account is inactive. Contact the business owner.',
  );
  return issueChallenge(user, await LoginChallenge.findOne({ user: user._id }));
}
export async function resendOtp({ challengeId }) {
  const challenge = await LoginChallenge.findOne({
    tokenHash: tokenHash(challengeId),
    state: 'issued',
  });
  if (
    !challenge ||
    Date.now() - challenge.credentialVerifiedAt >= maxChallengeAgeMs
  )
    throw invalid();
  assert(
    challenge.attempts < env.OTP_MAX_ATTEMPTS,
    429,
    'Too many incorrect codes. Sign in again.',
  );
  return issueChallenge(await challengeUser(challenge), challenge, true);
}
export async function verifyOtp(req, { challengeId, otp }) {
  const hash = tokenHash(challengeId);
  const challenge = await LoginChallenge.findOneAndUpdate(
    {
      tokenHash: hash,
      state: 'issued',
      expiresAt: { $gt: new Date() },
      credentialVerifiedAt: { $gt: new Date(Date.now() - maxChallengeAgeMs) },
      attempts: { $lt: env.OTP_MAX_ATTEMPTS },
    },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  ).select('+codeHash');
  if (!challenge) {
    const existing = await LoginChallenge.findOne({ tokenHash: hash });
    if (
      existing &&
      ['locked', 'issued'].includes(existing.state) &&
      existing.attempts >= env.OTP_MAX_ATTEMPTS
    )
      throw new ApiError(429, 'Too many incorrect codes. Sign in again.');
    throw invalid();
  }
  const valid =
    challenge.codeHash &&
    timingSafeEqual(
      Buffer.from(challenge.codeHash, 'hex'),
      Buffer.from(otpHash(challengeId, otp), 'hex'),
    );
  if (!valid) {
    if (challenge.attempts >= env.OTP_MAX_ATTEMPTS) {
      await LoginChallenge.updateOne(
        { _id: challenge._id, tokenHash: hash, state: 'issued' },
        { $set: { state: 'locked' }, $unset: { codeHash: 1 } },
      );
      throw new ApiError(429, 'Too many incorrect codes. Sign in again.');
    }
    throw new ApiError(422, 'The verification code is incorrect.');
  }
  const consumed = await LoginChallenge.findOneAndUpdate(
    {
      _id: challenge._id,
      tokenHash: hash,
      state: 'issued',
      expiresAt: { $gt: new Date() },
    },
    { $set: { state: 'consumed' }, $unset: { codeHash: 1 } },
    { returnDocument: 'after' },
  );
  if (!consumed) throw invalid();
  const user = await challengeUser(consumed);
  req.user = user;
  await User.updateOne(
    { _id: user._id },
    { $set: { lastLoginAt: new Date() } },
    { timestamps: false },
  );
  await audit(req, 'login', 'users', user);
  const token = jwt.sign({ version: user.tokenVersion }, env.JWT_SECRET, {
    subject: user.id,
    expiresIn: env.JWT_EXPIRES_IN,
    algorithm: 'HS256',
    issuer: 'agri-rental',
    audience: 'agri-internal',
  });
  return { user, token };
}
