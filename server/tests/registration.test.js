import { beforeAll, afterAll, describe, test, expect } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { app } from '../src/app.js';
import { User, AuditLog } from '../src/models/index.js';
import { RegistrationRequest } from '../src/modules/auth/registration-model.js';
import { connectDatabase } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { mailbox, deliveredCode, closeMailbox } from './helpers/mailbox.js';
const password = 'Registration-test-password-2026';
const post = (path, body, agent = request(app)) =>
  agent
    .post(`/api/v1/auth/${path}`)
    .set('Origin', env.CLIENT_ORIGIN)
    .send(body);
const details = () => ({
  name: 'New Team Member',
  email: `register-${randomUUID()}@agri.test`,
  password,
  confirmPassword: password,
});
const verify = (challengeId, otp) =>
  post('verify-registration', { challengeId, otp });
const resend = (challengeId) =>
  post('resend-registration-otp', { challengeId });
let owner;
beforeAll(async () => {
  await connectDatabase();
  if (!mongoose.connection.name.startsWith('agri_test_'))
    throw new Error('Refusing non-test database.');
  await User.create({
    name: 'Registration Owner',
    email: 'registration-owner@agri.test',
    role: 'Owner',
    passwordHash: await bcrypt.hash(password, 4),
  });
  owner = request.agent(app);
  const challenge = await post(
    'login',
    { email: 'registration-owner@agri.test', password },
    owner,
  );
  expect(
    (
      await post(
        'verify-otp',
        {
          challengeId: challenge.body.data.challengeId,
          otp: deliveredCode('registration-owner@agri.test'),
        },
        owner,
      )
    ).status,
  ).toBe(200);
}, 30000);
afterAll(async () => {
  if (
    mongoose.connection.readyState === 1 &&
    mongoose.connection.name.startsWith('agri_test_')
  )
    await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await closeMailbox();
});
test('email recovery is single-use and revokes the existing session', async () => {
  const email = 'recovery@agri.test';
  const user = await User.create({
    name: 'Recovery',
    email,
    role: 'Staff',
    passwordHash: await bcrypt.hash(password, 4),
  });
  expect((await post('forgot-password', { email })).status).toBe(202);
  const raw = mailbox.messages.findLast((m) => m.to === email).raw;
  const code = raw.match(/(?:^|\r?\n)([\w-]{43})(?:\r?\n|$)/)[1];
  const input = { email, code, password: 'Replacement-password-2026' };
  expect((await post('reset-password', input)).status).toBe(200);
  expect((await post('reset-password', input)).status).toBe(410);
  const updated = await User.findById(user._id).select('+passwordHash');
  expect(updated.tokenVersion).toBe(1);
  expect(await bcrypt.compare(input.password, updated.passwordHash)).toBe(true);
});
describe('Public team registration with email verification and owner approval', () => {
  test('accepts valid registration, sends email and creates no internal account or session before verification', async () => {
    const input = details();
    const response = await post('register', input);
    expect(response.status).toBe(202);
    expect(response.body.data.purpose).toBe('registration');
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(await User.exists({ email: input.email })).toBeNull();
    const stored = await RegistrationRequest.findOne({
      email: input.email,
    }).select('+passwordHash +codeHash');
    expect(stored.passwordHash).not.toBe(password);
    expect(await bcrypt.compare(password, stored.passwordHash)).toBe(true);
    const code = deliveredCode(input.email);
    expect(stored.codeHash).not.toBe(code);
    expect(stored.tokenHash).not.toBe(response.body.data.challengeId);
    expect(JSON.stringify(response.body)).not.toContain(code);
    expect(response.body.data.passwordHash).toBeUndefined();
  });
  test('validates password confirmation, strength and required identity fields', async () => {
    for (const patch of [
      { confirmPassword: 'Different-password-123' },
      { password: 'short', confirmPassword: 'short' },
      { email: 'invalid' },
      { name: '' },
    ])
      expect((await post('register', { ...details(), ...patch })).status).toBe(
        422,
      );
  });
  test.each([
    { role: 'Owner' },
    { role: 'Manager' },
    { active: true },
    { registrationStatus: 'Approved' },
  ])('rejects privilege fields in registration: %j', async (extra) => {
    const input = details();
    expect((await post('register', { ...input, ...extra })).status).toBe(422);
    expect(await User.exists({ email: input.email })).toBeNull();
  });
  test('registered email is normalized and an existing account cannot be overwritten', async () => {
    const input = details();
    const upper = input.email.toUpperCase();
    expect(
      (await post('register', { ...input, email: ` ${upper} ` })).status,
    ).toBe(202);
    expect(
      await RegistrationRequest.exists({ email: input.email }),
    ).toBeTruthy();
    const count = mailbox.messages.length;
    expect(
      (
        await post('register', {
          ...details(),
          email: 'registration-owner@agri.test',
        })
      ).status,
    ).toBe(409);
    expect(mailbox.messages.length).toBe(count);
  });
  test('verification creates only an inactive Staff account and the password remains hashed', async () => {
    const input = details();
    const r = await post('register', input);
    const result = await verify(
      r.body.data.challengeId,
      deliveredCode(input.email),
    );
    expect(result.status).toBe(201);
    expect(result.body.data.approvalRequired).toBe(true);
    expect(result.headers['set-cookie']).toBeUndefined();
    const user = await User.findOne({ email: input.email }).select(
      '+passwordHash',
    );
    expect(user.role).toBe('Staff');
    expect(user.active).toBe(false);
    expect(user.registrationStatus).toBe('Pending Approval');
    expect(user.emailVerifiedAt).toBeTruthy();
    expect(await bcrypt.compare(password, user.passwordHash)).toBe(true);
    const completed = await RegistrationRequest.findOne({
      email: input.email,
    }).select('+passwordHash +codeHash');
    expect(completed.passwordHash).toBeUndefined();
    expect(completed.codeHash).toBeUndefined();
    expect((await post('login', { email: input.email, password })).status).toBe(
      403,
    );
    expect(
      await AuditLog.exists({ resourceId: user._id, action: 'registration' }),
    ).toBeTruthy();
  });
  test('only owner approval grants access, followed by the normal email OTP sign-in flow', async () => {
    const input = details();
    const r = await post('register', input);
    expect(
      (await verify(r.body.data.challengeId, deliveredCode(input.email)))
        .status,
    ).toBe(201);
    const user = await User.findOne({ email: input.email });
    expect(
      (
        await request(app)
          .patch(`/api/v1/users/${user._id}`)
          .set('Origin', env.CLIENT_ORIGIN)
          .send({ active: true })
      ).status,
    ).toBe(401);
    const approved = await owner
      .patch(`/api/v1/users/${user._id}`)
      .set('Origin', env.CLIENT_ORIGIN)
      .send({ active: true });
    expect(approved.status).toBe(200);
    expect(approved.body.data.registrationStatus).toBe('Approved');
    const agent = request.agent(app);
    const login = await post('login', { email: input.email, password }, agent);
    expect(login.status).toBe(200);
    expect(login.headers['set-cookie']).toBeUndefined();
    expect(
      (
        await post(
          'verify-otp',
          {
            challengeId: login.body.data.challengeId,
            otp: deliveredCode(input.email),
          },
          agent,
        )
      ).status,
    ).toBe(200);
    expect((await agent.get('/api/v1/farmers')).status).toBe(200);
    expect(
      (
        await agent
          .post('/api/v1/equipment')
          .set('Origin', env.CLIENT_ORIGIN)
          .send({})
      ).status,
    ).toBe(403);
    expect((await post('logout', {}, agent)).status).toBe(200);
    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
  });
  test('registration codes cannot be used as login codes and wrong codes do not create accounts', async () => {
    const input = details();
    const r = await post('register', input);
    const code = deliveredCode(input.email);
    expect(
      (
        await post('verify-otp', {
          challengeId: r.body.data.challengeId,
          otp: code,
        })
      ).status,
    ).toBe(410);
    expect(
      (
        await verify(
          r.body.data.challengeId,
          code === '000000' ? '111111' : '000000',
        )
      ).status,
    ).toBe(422);
    expect(await User.exists({ email: input.email })).toBeNull();
  });
  test('expiry and single use are enforced independently of TTL cleanup', async () => {
    const input = details();
    const r = await post('register', input);
    const code = deliveredCode(input.email);
    await RegistrationRequest.updateOne(
      { email: input.email },
      { expiresAt: new Date(Date.now() - 1000) },
    );
    expect((await verify(r.body.data.challengeId, code)).status).toBe(410);
    expect(await User.exists({ email: input.email })).toBeNull();
    const next = details();
    const challenge = await post('register', next);
    const otp = deliveredCode(next.email);
    expect((await verify(challenge.body.data.challengeId, otp)).status).toBe(
      201,
    );
    expect((await verify(challenge.body.data.challengeId, otp)).status).toBe(
      410,
    );
  });
  test('wrong attempts lock the request and discard sensitive temporary data', async () => {
    const input = details();
    const r = await post('register', input);
    const code = deliveredCode(input.email);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < env.OTP_MAX_ATTEMPTS; i += 1)
      expect((await verify(r.body.data.challengeId, wrong)).status).toBe(
        i === env.OTP_MAX_ATTEMPTS - 1 ? 429 : 422,
      );
    expect((await verify(r.body.data.challengeId, code)).status).toBe(429);
    const pending = await RegistrationRequest.findOne({
      email: input.email,
    }).select('+passwordHash +codeHash');
    expect(pending.state).toBe('locked');
    expect(pending.passwordHash).toBeUndefined();
    expect(await User.exists({ email: input.email })).toBeNull();
  });
  test('resending obeys cooldowns, rotates the request and retains the chosen password', async () => {
    const input = details();
    const r = await post('register', input);
    const oldCode = deliveredCode(input.email);
    expect((await resend(r.body.data.challengeId)).status).toBe(429);
    expect((await post('register', input)).status).toBe(429);
    await RegistrationRequest.updateOne(
      { email: input.email },
      { lastSentAt: new Date(Date.now() - 301000) },
    );
    const replaced = await resend(r.body.data.challengeId);
    expect(replaced.status).toBe(200);
    expect((await verify(r.body.data.challengeId, oldCode)).status).toBe(410);
    expect(
      (await verify(replaced.body.data.challengeId, deliveredCode(input.email)))
        .status,
    ).toBe(201);
    expect(
      await bcrypt.compare(
        password,
        (await User.findOne({ email: input.email }).select('+passwordHash'))
          .passwordHash,
      ),
    ).toBe(true);
  });
  test('registration email caps and overall verification lifetime cannot be bypassed by resending', async () => {
    const input = details();
    let r = await post('register', input);
    for (let i = 0; i < 4; i += 1) {
      await RegistrationRequest.updateOne(
        { email: input.email },
        { lastSentAt: new Date(Date.now() - 301000) },
      );
      r = await resend(r.body.data.challengeId);
      expect(r.status).toBe(200);
    }
    await RegistrationRequest.updateOne(
      { email: input.email },
      { lastSentAt: new Date(Date.now() - 301000) },
    );
    expect((await resend(r.body.data.challengeId)).status).toBe(429);
    await RegistrationRequest.updateOne(
      { email: input.email },
      { startedAt: new Date(Date.now() - 16 * 60000) },
    );
    expect((await resend(r.body.data.challengeId)).status).toBe(410);
  });
  test('concurrent verification creates at most one account without granting a session', async () => {
    const input = details();
    const r = await post('register', input);
    const code = deliveredCode(input.email);
    const results = await Promise.all([
      verify(r.body.data.challengeId, code),
      verify(r.body.data.challengeId, code),
    ]);
    expect(results.filter((value) => value.status === 201)).toHaveLength(1);
    expect(results.every((value) => !value.headers['set-cookie'])).toBe(true);
    expect(await User.countDocuments({ email: input.email })).toBe(1);
  });
  test('SMTP rejection fails closed without creating an account', async () => {
    const input = details();
    mailbox.rejectMessages = true;
    try {
      expect((await post('register', input)).status).toBe(503);
      expect(await User.exists({ email: input.email })).toBeNull();
      const pending = await RegistrationRequest.findOne({
        email: input.email,
      }).select('+passwordHash +codeHash');
      expect(pending.state).toBe('failed');
      expect(pending.passwordHash).toBeUndefined();
      expect(pending.codeHash).toBeUndefined();
    } finally {
      mailbox.rejectMessages = false;
    }
  });
  test('missing SMTP settings do not create a pending request or account', async () => {
    const input = details();
    const host = env.SMTP_HOST;
    env.SMTP_HOST = '';
    try {
      expect((await post('register', input)).status).toBe(503);
      expect(await User.exists({ email: input.email })).toBeNull();
      expect(
        await RegistrationRequest.exists({ email: input.email }),
      ).toBeNull();
    } finally {
      env.SMTP_HOST = host;
    }
  });
});
