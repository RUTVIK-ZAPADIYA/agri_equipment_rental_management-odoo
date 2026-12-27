import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { Farmer, User } from '../../models/index.js';
import { env } from '../../config/env.js';
import { atomic } from '../../config/db.js';
import { cookieOptions } from '../../middleware/security.js';
import { audit } from '../../services/audit.js';
import {
  canReceive,
  emailTransport,
  sendLoginOtp,
} from '../../services/email.js';
import { ApiError, assert } from '../../utils/errors.js';
import { id } from '../../validators/resources.js';
import { registered } from '../public/requests.js';
import { FarmerAccess, FarmerChallenge } from './model.js';
import { endSessions } from './sessions.js';
const minute = 60000;
const day = 1440 * minute;
const linkHours = 48;
const sessionDays = 30;
// Farmers and the team have different cookies and token audiences, so neither
// session can ever open the other side.
const audience = 'agri-farmer';
export const farmerCookie =
  env.NODE_ENV === 'production' ? '__Host-agri_farmer' : 'agri_farmer';
const digest = (token) => createHash('sha256').update(token).digest('hex');
const codeHash = (token, code) =>
  createHmac('sha256', env.JWT_SECRET)
    .update(`agri-farmer-code:${token}:${code}`)
    .digest('hex');
const newToken = () => randomBytes(32).toString('base64url');
const secret = z.string().regex(/^[\w-]{43}$/);
export const phoneSchema = z
  .object({
    phone: z
      .string()
      .trim()
      .regex(/^\+?[\d ]{10,17}$/, 'Enter your mobile number.'),
  })
  .strict();
export const codeSchema = z
  .object({ challengeId: secret, code: z.string().regex(/^\d{6}$/) })
  .strict();
export const linkSchema = z.object({ token: secret }).strict();
/** Limits guessing: at most ten codes a day, each with a few attempts. */
async function mayReceiveCode(farmer) {
  const recent = await FarmerChallenge.find({
    farmer: farmer._id,
    createdAt: { $gt: new Date(Date.now() - day) },
  })
    .select('createdAt')
    .lean();
  const since = (ms) =>
    recent.filter((c) => Date.now() - c.createdAt < ms).length;
  return (
    recent.length < 10 &&
    since(15 * minute) < 5 &&
    since(env.OTP_RESEND_SECONDS * 1000) === 0
  );
}
async function sendCode(phone, challengeId) {
  const farmer = await registered(phone);
  if (
    !farmer ||
    !canReceive(farmer.email) ||
    (await switchedOff(farmer)) ||
    !(await mayReceiveCode(farmer))
  )
    return;
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  await FarmerChallenge.create({
    farmer: farmer._id,
    tokenHash: digest(challengeId),
    codeHash: codeHash(challengeId, code),
    expiresAt: new Date(Date.now() + env.OTP_EXPIRES_MINUTES * minute),
  });
  await sendLoginOtp(farmer.email, code, 'farmer sign-in');
}
/**
 * The answer is the same, and equally fast, for every number: the form cannot
 * be used to find out who is a customer.
 */
export function requestCode(req) {
  const { phone } = phoneSchema.parse(req.body);
  try {
    emailTransport();
  } catch {
    throw new ApiError(
      503,
      'Codes cannot be sent now. Please ask the office for a sign-in link.',
    );
  }
  const challengeId = newToken();
  sendCode(phone, challengeId).catch((error) =>
    console.error('Farmer sign-in code was not sent:', error.message),
  );
  return {
    challengeId,
    minutes: env.OTP_EXPIRES_MINUTES,
    resendSeconds: env.OTP_RESEND_SECONDS,
  };
}
const activeFarmer = (farmer) =>
  Farmer.findOne({ _id: farmer, deletedAt: null });
/** An account that the office switched off closes every way in. */
const switchedOff = (farmer) =>
  User.exists({
    farmer: farmer._id,
    active: false,
    deletedAt: null,
    registrationStatus: { $ne: 'Pending Approval' },
  });
/** The email and password of a Farmer account lead to the same portal. */
export async function openAccount(req, res, user) {
  const farmer = user.farmer && (await activeFarmer(user.farmer));
  assert(
    farmer,
    403,
    'This account is not connected to a farmer. Please call the office.',
  );
  return open(req, res, farmer);
}
async function open(req, res, farmer) {
  const access = await FarmerAccess.findOneAndUpdate(
    { farmer: farmer._id },
    { $set: { lastLoginAt: new Date() }, $setOnInsert: { version: 0 } },
    { upsert: true, returnDocument: 'after' },
  );
  req.farmer = farmer;
  await audit(req, 'portal sign-in', 'farmers', farmer);
  const token = jwt.sign({ version: access.version }, env.JWT_SECRET, {
    subject: farmer.id,
    expiresIn: sessionDays + 'd',
    algorithm: 'HS256',
    issuer: 'agri-rental',
    audience,
  });
  res.cookie(farmerCookie, token, {
    ...cookieOptions,
    maxAge: sessionDays * day,
  });
  return { signedIn: true };
}
export async function verifyCode(req, res) {
  const { challengeId, code } = codeSchema.parse(req.body);
  // One message for every failure; a different one would reveal who is a customer.
  const refused = () =>
    new ApiError(422, 'This code is wrong or has expired. Ask for a new one.');
  const valid = {
    tokenHash: digest(challengeId),
    codeHash: { $exists: true },
    expiresAt: { $gt: new Date() },
  };
  const challenge = await FarmerChallenge.findOneAndUpdate(
    { ...valid, attempts: { $lt: env.OTP_MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  ).select('+codeHash');
  if (
    !challenge?.codeHash ||
    !timingSafeEqual(
      Buffer.from(challenge.codeHash, 'hex'),
      Buffer.from(codeHash(challengeId, code), 'hex'),
    )
  )
    throw refused();
  const used = await FarmerChallenge.findOneAndUpdate(
    { ...valid, _id: challenge._id },
    { $unset: { codeHash: 1 } },
  );
  const farmer = used && (await activeFarmer(used.farmer));
  if (!farmer || (await switchedOff(farmer))) throw refused();
  return open(req, res, farmer);
}
export async function openLink(req, res) {
  const { token } = linkSchema.parse(req.body);
  const access = await FarmerAccess.findOneAndUpdate(
    { linkHash: digest(token), linkUntil: { $gt: new Date() } },
    { $unset: { linkHash: 1, linkUntil: 1 } },
  );
  const farmer = access && (await activeFarmer(access.farmer));
  assert(
    farmer && !(await switchedOff(farmer)),
    410,
    'This link has expired or was already used. Ask the office for a new one.',
  );
  return open(req, res, farmer);
}
export async function authenticateFarmer(req, _res, next) {
  const expired = new ApiError(401, 'Please sign in.');
  let claims;
  try {
    claims = jwt.verify(req.cookies[farmerCookie] || '', env.JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: 'agri-rental',
      audience,
    });
  } catch {
    return next(expired);
  }
  const [farmer, access] = await Promise.all([
    activeFarmer(claims.sub),
    FarmerAccess.findOne({ farmer: claims.sub }),
  ]);
  if (!farmer || !access || access.version !== claims.version)
    return next(expired);
  req.farmer = farmer;
  next();
}
export async function signOut(req, res) {
  await endSessions(req.farmer._id);
  res.clearCookie(farmerCookie, cookieOptions);
  return { signedOut: true };
}
/* What the office can do for a farmer. */
async function customer(req) {
  const farmer = await activeFarmer(id.parse(req.params.id));
  assert(farmer, 404, 'Farmer not found.');
  return farmer;
}
export async function accessState(req) {
  const farmer = await customer(req);
  const access = await FarmerAccess.findOne({ farmer: farmer._id }).lean();
  return {
    lastLoginAt: access?.lastLoginAt || null,
    linkUntil: access?.linkUntil > new Date() ? access.linkUntil : null,
    emailCodes: canReceive(farmer.email),
  };
}
export async function createLink(req) {
  const farmer = await customer(req);
  assert(
    !(await switchedOff(farmer)),
    409,
    'This farmer’s account is inactive. Activate it under Team first.',
  );
  const token = newToken();
  const linkUntil = new Date(Date.now() + linkHours * 60 * minute);
  await atomic(async (session) => {
    await FarmerAccess.updateOne(
      { farmer: farmer._id },
      {
        $set: { linkHash: digest(token), linkUntil },
        $setOnInsert: { version: 0 },
      },
      { upsert: true, session },
    );
    await audit(req, 'create portal link', 'farmers', farmer, session);
  });
  return { token, linkUntil };
}
export async function revokeAccess(req) {
  const farmer = await customer(req);
  await atomic(async (session) => {
    await endSessions(farmer._id, session);
    await audit(req, 'end portal access', 'farmers', farmer, session);
  });
  return { signedOut: true };
}
