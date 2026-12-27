import bcrypt from 'bcrypt';
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { User, Village } from '../../models/index.js';
import { RegistrationRequest } from './registration-model.js';
import { env } from '../../config/env.js';
import { atomic } from '../../config/db.js';
import { ApiError, assert } from '../../utils/errors.js';
import { emailTransport, sendLoginOtp } from '../../services/email.js';
import { audit } from '../../services/audit.js';
import { openAccount } from '../farmer/access.js';
import { admitFarmer } from './registration-farmer.js';
const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const hashCode = (token, code) =>
  createHmac('sha256', env.JWT_SECRET)
    .update(`agri-registration-otp:${token}:${code}`)
    .digest('hex');
const windowMs = 15 * 60000;
const invalid = () =>
  new ApiError(
    410,
    'This registration code expired or was already used. Restart registration.',
  );
async function assertNewEmail(email, session = null) {
  assert(
    !(await User.exists({ email }).session(session)),
    409,
    'An account already exists for this email. Sign in or contact the business owner.',
  );
}
async function issue(input, previous, resend = false) {
  emailTransport();
  await assertNewEmail(input.email);
  const now = new Date();
  if (previous) {
    assert(
      now - previous.lastSentAt >= env.OTP_RESEND_SECONDS * 1000,
      429,
      'Please wait before requesting another registration code.',
    );
    assert(
      now - previous.windowStartedAt >= windowMs || previous.sendCount < 5,
      429,
      'Too many registration emails. Try again in 15 minutes.',
    );
  }
  const challengeId = randomBytes(32).toString('base64url');
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  const sameWindow = previous && now - previous.windowStartedAt < windowMs;
  const data = {
    name: input.name,
    email: input.email,
    phone: input.phone,
    village: input.village ?? null,
    villageName: input.villageName ?? null,
    tokenHash: hashToken(challengeId),
    codeHash: hashCode(challengeId, code),
    state: 'sending',
    attempts: resend ? previous.attempts : 0,
    expiresAt: new Date(now.getTime() + env.OTP_EXPIRES_MINUTES * 60000),
    startedAt: resend ? previous.startedAt : now,
    lastSentAt: now,
    windowStartedAt: sameWindow ? previous.windowStartedAt : now,
    sendCount: sameWindow ? previous.sendCount + 1 : 1,
    purgeAt: new Date(now.getTime() + 24 * 3600000),
  };
  if (!resend) data.passwordHash = await bcrypt.hash(input.password, 12);
  let request;
  try {
    request = previous
      ? await RegistrationRequest.findOneAndUpdate(
          {
            _id: previous._id,
            tokenHash: previous.tokenHash,
            updatedAt: previous.updatedAt,
            state: previous.state,
          },
          { $set: data },
          { returnDocument: 'after', runValidators: true },
        )
      : await RegistrationRequest.create(data);
  } catch (error) {
    if (error.code === 11000)
      throw new ApiError(
        429,
        'A registration request is already in progress. Please wait.',
      );
    throw error;
  }
  assert(request, 409, 'This registration changed. Restart registration.');
  try {
    await sendLoginOtp(input.email, code, 'registration');
  } catch (error) {
    await RegistrationRequest.updateOne(
      { _id: request._id, tokenHash: data.tokenHash, state: 'sending' },
      { $set: { state: 'failed' }, $unset: { codeHash: 1, passwordHash: 1 } },
    );
    throw error;
  }
  const sent = await RegistrationRequest.updateOne(
    { _id: request._id, tokenHash: data.tokenHash, state: 'sending' },
    { $set: { state: 'issued' } },
  );
  assert(
    sent.modifiedCount === 1,
    409,
    'This registration changed. Restart registration.',
  );
  return {
    purpose: 'registration',
    requiresOtp: true,
    challengeId,
    expiresAt: data.expiresAt,
    resendAvailableAt: new Date(now.getTime() + env.OTP_RESEND_SECONDS * 1000),
    message: 'A registration verification code was sent to your email.',
  };
}
export async function register(input) {
  assert(
    !input.village ||
      (await Village.exists({ _id: input.village, deletedAt: null })),
    422,
    'Choose your village from the list.',
  );
  return issue(
    input,
    await RegistrationRequest.findOne({ email: input.email }),
  );
}
export async function resendRegistration({ challengeId }) {
  const pending = await RegistrationRequest.findOne({
    tokenHash: hashToken(challengeId),
    state: 'issued',
  });
  if (!pending || Date.now() - pending.startedAt >= windowMs) throw invalid();
  assert(
    pending.attempts < env.OTP_MAX_ATTEMPTS,
    429,
    'Too many incorrect codes. Restart registration.',
  );
  return issue(pending, pending, true);
}
export async function verifyRegistration(req, res, { challengeId, otp }) {
  const tokenHash = hashToken(challengeId);
  const request = await RegistrationRequest.findOneAndUpdate(
    {
      tokenHash,
      state: 'issued',
      expiresAt: { $gt: new Date() },
      startedAt: { $gt: new Date(Date.now() - windowMs) },
      attempts: { $lt: env.OTP_MAX_ATTEMPTS },
    },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  ).select('+codeHash +passwordHash');
  if (!request) {
    const previous = await RegistrationRequest.findOne({ tokenHash });
    if (
      previous &&
      ['issued', 'locked'].includes(previous.state) &&
      previous.attempts >= env.OTP_MAX_ATTEMPTS
    )
      throw new ApiError(
        429,
        'Too many incorrect codes. Restart registration.',
      );
    throw invalid();
  }
  const valid =
    request.codeHash &&
    timingSafeEqual(
      Buffer.from(request.codeHash, 'hex'),
      Buffer.from(hashCode(challengeId, otp), 'hex'),
    );
  if (!valid) {
    if (request.attempts >= env.OTP_MAX_ATTEMPTS) {
      await RegistrationRequest.updateOne(
        { _id: request._id, tokenHash, state: 'issued' },
        { $set: { state: 'locked' }, $unset: { codeHash: 1, passwordHash: 1 } },
      );
      throw new ApiError(
        429,
        'Too many incorrect codes. Restart registration.',
      );
    }
    throw new ApiError(422, 'The registration code is incorrect.');
  }
  const account = await atomic(async (session) => {
    await assertNewEmail(request.email, session);
    const consumed = await RegistrationRequest.findOneAndUpdate(
      {
        _id: request._id,
        tokenHash,
        state: 'issued',
        expiresAt: { $gt: new Date() },
      },
      { $set: { state: 'consumed' }, $unset: { codeHash: 1, passwordHash: 1 } },
      { returnDocument: 'after', session },
    );
    if (!consumed) throw invalid();
    const farmer = await admitFarmer(req, request, session);
    const [user] = await User.create(
      [
        {
          name: request.name,
          email: request.email,
          phone: request.phone,
          passwordHash: request.passwordHash,
          // Whoever registers is a farmer. Only the office enrolls the team.
          role: 'Farmer',
          farmer: farmer?._id,
          active: Boolean(farmer),
          registrationStatus: farmer ? 'Approved' : 'Pending Approval',
          emailVerifiedAt: new Date(),
        },
      ],
      { session },
    );
    await audit(req, 'registration', 'users', user, session);
    return user;
  });
  if (!account.active)
    return {
      registrationComplete: true,
      approvalRequired: true,
      message:
        'Your email is verified. Our office will check your details and open your account.',
    };
  await openAccount(req, res, account);
  return { registrationComplete: true, portal: '/farmer' };
}
