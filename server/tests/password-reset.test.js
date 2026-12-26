import { beforeAll, afterAll, test, expect } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { app } from '../src/app.js';
import { User, AuditLog } from '../src/models/index.js';
import { PasswordReset } from '../src/modules/auth/password-reset-model.js';
import { connectDatabase } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { mailbox, deliveredCode, closeMailbox } from './helpers/mailbox.js';

const original = 'Original-password-2026';
const password = 'Updated-password-2026';
const post = (path, body, agent = request(app)) =>
  agent
    .post('/api/v1/auth/' + path)
    .set('Origin', env.CLIENT_ORIGIN)
    .send(body);
async function account(extra = {}) {
  return User.create({
    name: 'Reset Test',
    email: randomUUID() + '@agri.test',
    role: 'Staff',
    passwordHash: await bcrypt.hash(original, 4),
    ...extra,
  });
}
async function issue(user) {
  const result = await post('forgot-password', { email: user.email });
  expect(result.status).toBe(202);
  await waitForDelivery(user);
  return {
    challengeId: result.body.data.challengeId,
    otp: deliveredCode(user.email),
    password,
    confirmPassword: password,
  };
}
async function waitForDelivery(user, state = 'issued') {
  for (let i = 0; i < 100; i++) {
    const reset = await PasswordReset.findOne({ user: user._id });
    if (reset?.state === state) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Reset email delivery did not reach ' + state);
}
beforeAll(connectDatabase);
afterAll(async () => {
  if (mongoose.connection.name?.startsWith('agri_test_'))
    await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await closeMailbox();
});
test('resets a password, revokes the current session, sends confirmation and requires normal login', async () => {
  const user = await account();
  const agent = request.agent(app);
  const login = await post(
    'login',
    { email: user.email, password: original },
    agent,
  );
  await post(
    'verify-otp',
    {
      challengeId: login.body.data.challengeId,
      otp: deliveredCode(user.email),
    },
    agent,
  ).expect(200);
  const input = await issue(user);
  const stored = await PasswordReset.findOne({ user: user._id }).select(
    '+codeHash',
  );
  expect(stored.tokenHash).not.toBe(input.challengeId);
  expect(stored.codeHash).not.toContain(input.otp);
  const result = await post('reset-password', input);
  expect(result.status).toBe(200);
  expect(result.headers['set-cookie']).toBeUndefined();
  const updated = await User.findById(user._id).select('+passwordHash');
  expect(await bcrypt.compare(password, updated.passwordHash)).toBe(true);
  expect(updated.tokenVersion).toBe(1);
  expect(
    await AuditLog.countDocuments({
      action: 'password reset',
      resourceId: user._id,
    }),
  ).toBe(1);
  expect(mailbox.messages.at(-1).raw).toContain('password was changed');
  await agent.get('/api/v1/auth/me').expect(401);
  await post('login', { email: user.email, password: original }).expect(401);
  await post('login', { email: user.email, password }).expect(200);
  await post('reset-password', input).expect(410);
});
test('unknown, inactive, deleted and unapproved accounts receive the generic response with no email', async () => {
  for (const extra of [
    null,
    { active: false },
    { deletedAt: new Date() },
    { registrationStatus: 'Pending Approval' },
  ]) {
    const user = extra
      ? await account(extra)
      : { email: randomUUID() + '@agri.test' };
    const count = mailbox.messages.length;
    const res = await post('forgot-password', { email: user.email }).expect(
      202,
    );
    expect(res.body.data.message).toContain('If this email');
    expect(res.body.data.challengeId).toHaveLength(43);
    expect(mailbox.messages.length).toBe(count);
  }
});
test('rejects weak passwords and mismatches without consuming the code', async () => {
  const user = await account();
  const input = await issue(user);
  await post('reset-password', {
    ...input,
    password: 'weak',
    confirmPassword: 'weak',
  }).expect(422);
  await post('reset-password', {
    ...input,
    confirmPassword: 'Different-password-2026',
  }).expect(422);
  expect((await PasswordReset.findOne({ user: user._id })).attempts).toBe(0);
  await post('reset-password', input).expect(200);
});
test('expires codes and enforces the maximum wrong-code attempts', async () => {
  const user = await account();
  const input = await issue(user);
  const wrong = input.otp === '000000' ? '111111' : '000000';
  for (let i = 0; i < env.OTP_MAX_ATTEMPTS; i++)
    await post('reset-password', { ...input, otp: wrong }).expect(422);
  await post('reset-password', input).expect(410);
  const other = await account();
  const expired = await issue(other);
  await PasswordReset.updateOne(
    { user: other._id },
    { $set: { expiresAt: new Date(0) } },
  );
  await post('reset-password', expired).expect(410);
});
test('cooldown and account sending limit prevent excess email, and a new code invalidates the previous code', async () => {
  const user = await account();
  const old = await issue(user);
  const count = mailbox.messages.length;
  await post('forgot-password', { email: user.email }).expect(202);
  expect(mailbox.messages.length).toBe(count);
  await PasswordReset.updateOne(
    { user: user._id },
    { $set: { lastSentAt: new Date(0) } },
  );
  const latest = await issue(user);
  await post('reset-password', old).expect(410);
  await post('reset-password', latest).expect(200);
  await PasswordReset.updateOne(
    { user: user._id },
    { $set: { lastSentAt: new Date(0), sendCount: 5 } },
  );
  const before = mailbox.messages.length;
  await post('forgot-password', { email: user.email }).expect(202);
  expect(mailbox.messages.length).toBe(before);
});
test('concurrent correct submissions change the password once', async () => {
  const user = await account();
  const input = await issue(user);
  const results = await Promise.all([
    post('reset-password', input),
    post('reset-password', input),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 410]);
  expect((await User.findById(user._id)).tokenVersion).toBe(1);
});
test('changed or disabled accounts cannot use an outstanding reset code', async () => {
  for (const change of [
    { $inc: { tokenVersion: 1 } },
    { $set: { active: false } },
    { $set: { email: randomUUID() + '@agri.test' } },
  ]) {
    const user = await account();
    const input = await issue(user);
    await User.updateOne({ _id: user._id }, change);
    await post('reset-password', input).expect(410);
    const current = await User.findById(user._id).select('+passwordHash');
    expect(await bcrypt.compare(original, current.passwordHash)).toBe(true);
  }
});
test('SMTP failure invalidates the challenge and exposes no account information', async () => {
  const user = await account();
  mailbox.rejectMessages = true;
  let res;
  try {
    res = await post('forgot-password', { email: user.email }).expect(202);
    await waitForDelivery(user, 'failed');
  } finally {
    mailbox.rejectMessages = false;
  }
  expect(
    (await PasswordReset.findOne({ user: user._id }).select('+codeHash'))
      .codeHash,
  ).toBeUndefined();
  await post('reset-password', {
    challengeId: res.body.data.challengeId,
    otp: '123456',
    password,
    confirmPassword: password,
  }).expect(410);
});
test('older active accounts without the exact approved status can reset their password', async () => {
  for (const change of [
    { $unset: { registrationStatus: 1 } },
    { $set: { registrationStatus: true } },
  ]) {
    const user = await account();
    await User.collection.updateOne({ _id: user._id }, change);
    await post('reset-password', await issue(user)).expect(200);
    await post('login', { email: user.email, password }).expect(200);
  }
});
