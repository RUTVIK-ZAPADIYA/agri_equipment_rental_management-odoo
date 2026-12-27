import { afterAll, beforeAll, expect, test } from '@jest/globals';
import request from 'supertest';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import * as M from '../src/models/index.js';
import { FarmerAccess, FarmerChallenge } from '../src/modules/farmer/model.js';
import { deliveredCode, mailbox } from './helpers/mailbox.js';
import {
  buildWorld,
  call,
  closeWorld,
  get,
  hour,
  op,
  post,
} from './helpers/world.js';
const replica =
  process.env.AGRI_EXPECT_TRANSACTIONS === 'true' ? test : test.skip;
let w;
let other;
let me;
const visitor = () => request.agent(app);
const mails = () => mailbox.messages.filter((m) => m.to === w.farmer.email);
/** The code leaves after the answer, so that answers take the same time. */
async function until(check) {
  for (let i = 0; i < 100; i += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Nothing happened in time.');
}
async function askCode(agent, phone = '+91 98888 88888') {
  await FarmerChallenge.updateMany(
    {},
    { $set: { createdAt: new Date(Date.now() - 16 * 60000) } },
  );
  const before = mails().length;
  const { body } = await post(agent, '/farmer/auth/code', { phone }).expect(
    202,
  );
  await until(() => mails().length > before);
  return {
    challengeId: body.data.challengeId,
    code: deliveredCode(w.farmer.email),
  };
}
async function byLink(farmer) {
  const { body } = await post(
    w.as.staff,
    `/farmers/${farmer.id}/portal-access`,
  ).expect(201);
  const agent = visitor();
  await post(agent, '/farmer/auth/link', { token: body.data.token }).expect(
    200,
  );
  return agent;
}
const wish = (extra = {}) => ({
  service: w.service.id,
  field: w.field.id,
  startAt: w.at(3, 10).toISOString(),
  quantity: 2,
  ...extra,
});
beforeAll(async () => {
  w = await buildWorld();
  other = await M.Farmer.create({
    name: 'Neighbour',
    phone: '9777777777',
    village: w.village._id,
  });
  me = visitor();
  const { challengeId, code } = await askCode(me);
  await post(me, '/farmer/auth/verify', { challengeId, code }).expect(200);
});
afterAll(closeWorld);

test('a farmer signs in with an emailed code and sees only the own profile', async () => {
  const { body } = await get(me, '/farmer/me').expect(200);
  expect(body.data).toMatchObject({
    name: 'Field customer',
    village: 'Gondal, Rajkot',
    fields: [{ identifier: 'North' }],
  });
  expect(await M.AuditLog.findOne({ action: 'portal sign-in' })).toMatchObject({
    role: 'Farmer',
    summary: 'portal sign-in: Field customer',
  });
});
test('the form does not reveal who is a customer', async () => {
  const known = await askCode(visitor());
  const sent = mailbox.messages.length;
  const unknown = await post(visitor(), '/farmer/auth/code', {
    phone: '7000000009',
  }).expect(202);
  const noEmail = await post(visitor(), '/farmer/auth/code', {
    phone: other.phone,
  }).expect(202);
  expect(Object.keys(unknown.body.data)).toEqual(
    Object.keys(noEmail.body.data),
  );
  const wrong = known.code === '000000' ? '000001' : '000000';
  const answers = [];
  for (const challengeId of [known.challengeId, unknown.body.data.challengeId])
    answers.push(
      await post(visitor(), '/farmer/auth/verify', {
        challengeId,
        code: wrong,
      }),
    );
  expect(answers.map((a) => a.status)).toEqual([422, 422]);
  expect(answers[0].body.error.message).toBe(answers[1].body.error.message);
  expect(mailbox.messages).toHaveLength(sent);
});
test('a code works once and stops after too many attempts', async () => {
  const first = await askCode(visitor());
  const good = { challengeId: first.challengeId, code: first.code };
  await post(visitor(), '/farmer/auth/verify', good).expect(200);
  await post(visitor(), '/farmer/auth/verify', good).expect(422);
  const second = await askCode(visitor());
  const wrong = second.code === '000000' ? '000001' : '000000';
  for (let i = 0; i < env.OTP_MAX_ATTEMPTS; i += 1)
    await post(visitor(), '/farmer/auth/verify', {
      challengeId: second.challengeId,
      code: wrong,
    }).expect(422);
  await post(visitor(), '/farmer/auth/verify', {
    challengeId: second.challengeId,
    code: second.code,
  }).expect(422);
  // Another code within a minute is not sent, and the answer does not say so.
  const count = mails().length;
  await askCode(visitor());
  await post(visitor(), '/farmer/auth/code', { phone: w.farmer.phone }).expect(
    202,
  );
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(mails()).toHaveLength(count + 1);
});
test('farmer and team sessions do not open each other', async () => {
  await get(visitor(), '/farmer/me').expect(401);
  await get(w.as.owner, '/farmer/me').expect(401);
  for (const path of ['/bookings', '/farmers', '/auth/me', '/notifications'])
    await get(me, path).expect(401);
  // The farmer's token is refused under the team's cookie name as well.
  const agent = visitor();
  const { body } = await post(
    w.as.staff,
    `/farmers/${w.farmer.id}/portal-access`,
  ).expect(201);
  const signedIn = await post(agent, '/farmer/auth/link', {
    token: body.data.token,
  }).expect(200);
  const [cookie] = signedIn.headers['set-cookie'];
  expect(cookie).toMatch(/HttpOnly/);
  expect(cookie).toMatch(/SameSite=Strict/);
  const token = cookie.match(/^agri_farmer=([^;]+)/)[1];
  await request(app)
    .get('/api/v1/bookings')
    .set('Cookie', 'agri_session=' + token)
    .expect(401);
});
test('the office gives a sign-in link that works once and can be ended', async () => {
  const path = `/farmers/${other.id}/portal-access`;
  await post(w.as.amar, path).expect(403);
  await post(visitor(), path).expect(401);
  const { body } = await post(w.as.staff, path).expect(201);
  const { token } = body.data;
  const agent = visitor();
  await post(agent, '/farmer/auth/link', { token }).expect(200);
  await post(visitor(), '/farmer/auth/link', { token }).expect(410);
  expect((await get(agent, '/farmer/me')).body.data.name).toBe('Neighbour');
  const state = await get(w.as.staff, path).expect(200);
  expect(state.body.data).toMatchObject({ linkUntil: null, emailCodes: false });
  expect(state.body.data.lastLoginAt).toBeTruthy();
  await call(w.as.staff, 'delete', path).expect(200);
  await get(agent, '/farmer/me').expect(401);
  // An expired link is refused.
  const late = await post(w.as.staff, path).expect(201);
  await FarmerAccess.updateOne(
    { farmer: other._id },
    { $set: { linkUntil: new Date(Date.now() - 1000) } },
  );
  await post(visitor(), '/farmer/auth/link', {
    token: late.body.data.token,
  }).expect(410);
  expect(JSON.stringify(await M.AuditLog.find().lean())).not.toContain(token);
});
test('signing out and deactivation end the session', async () => {
  const agent = await byLink(other);
  await post(agent, '/farmer/auth/logout').expect(200);
  await get(agent, '/farmer/me').expect(401);
  const again = await byLink(other);
  await M.Farmer.updateOne({ _id: other._id }, { deletedAt: new Date() });
  await get(again, '/farmer/me').expect(401);
  await M.Farmer.updateOne({ _id: other._id }, { deletedAt: null });
});
test('a farmer requests a machine and cancels it again', async () => {
  const offered = await get(me, '/farmer/services').expect(200);
  expect(offered.body.data).toMatchObject([
    { name: 'Ploughing', ratePaise: 10000, operator: true },
  ]);
  const { body } = await post(me, '/farmer/bookings', wish()).expect(201);
  expect(body.data).toMatchObject({
    status: 'Pending',
    service: 'Ploughing',
    estimatePaise: 20000,
    canCancel: true,
  });
  const saved = await M.Booking.findById(body.data._id);
  expect(saved).toMatchObject({ source: 'Website' });
  expect(saved.farmer.equals(w.farmer._id)).toBe(true);
  expect(saved.endAt - saved.startAt).toBe(2 * hour);
  await post(me, '/farmer/bookings', wish()).expect(409);
  await post(
    me,
    '/farmer/bookings',
    wish({ startAt: new Date(Date.now() - hour).toISOString() }),
  ).expect(422);
  // Nobody can choose another customer, a price or someone else's field.
  await post(me, '/farmer/bookings', wish({ farmer: other.id })).expect(422);
  await post(me, '/farmer/bookings', wish({ discountPaise: 5 })).expect(422);
  const neighbour = await byLink(other);
  await post(neighbour, '/farmer/bookings', wish()).expect(422);
  const path = `/farmer/bookings/${body.data._id}`;
  await get(neighbour, path).expect(404);
  await post(neighbour, path + '/cancel', {}).expect(404);
  expect((await get(neighbour, '/farmer/bookings')).body.data).toEqual([]);
  const gone = await post(me, path + '/cancel', { reason: 'Rain' }).expect(200);
  expect(gone.body.data).toMatchObject({
    status: 'Cancelled',
    canCancel: false,
  });
  await post(me, path + '/cancel', {}).expect(409);
  expect((await M.Booking.findById(saved._id)).history.at(-1).reason).toBe(
    'Cancelled by the farmer: Rain',
  );
  expect(
    await M.Notification.countDocuments({
      title: 'Farmer cancelled a booking',
    }),
  ).toBeGreaterThan(0);
});
test('a confirmed booking close to its start needs a call', async () => {
  const b = await w.book(w.at(4, 9), w.at(4, 11));
  await M.Booking.updateOne(
    { _id: b._id },
    {
      status: 'Confirmed',
      startAt: new Date(Date.now() + 5 * hour),
      endAt: new Date(Date.now() + 7 * hour),
    },
  );
  const refused = await post(me, `/farmer/bookings/${b.id}/cancel`, {}).expect(
    409,
  );
  expect(refused.body.error.message).toMatch(/call the office/);
});
test('open requests are limited', async () => {
  for (let i = 0; i < 5; i += 1)
    await post(
      me,
      '/farmer/bookings',
      wish({ startAt: w.at(10 + i, 10).toISOString() }),
    ).expect(201);
  await post(
    me,
    '/farmer/bookings',
    wish({ startAt: w.at(20, 10).toISOString() }),
  ).expect(409);
  await M.Booking.updateMany({ status: 'Pending' }, { status: 'Cancelled' });
});
test('a message reaches the office, and the language can be changed', async () => {
  await post(me, '/farmer/messages', { text: 'Is the road open?' }).expect(201);
  expect(await M.Task.findOne({ channel: 'Farmer portal' })).toMatchObject({
    kind: 'Farmer inquiry',
    title: 'Message from Field customer',
    status: 'Open',
  });
  const foreign = await M.Booking.create({
    number: 'BK-FOREIGN',
    farmer: other._id,
    service: w.service._id,
    startAt: w.at(5, 9),
    endAt: w.at(5, 10),
    agreedRatePaise: 1,
    rateVersion: 1,
    rateUnit: 'Hour',
    quantity: 1,
  });
  await post(me, '/farmer/messages', {
    text: 'Hello',
    booking: foreign.id,
  }).expect(404);
  await call(me, 'patch', '/farmer/me', { language: 'Hindi' }).expect(200);
  expect((await M.Farmer.findById(w.farmer._id)).language).toBe('Hindi');
  await call(me, 'patch', '/farmer/me', { phone: '1' }).expect(422);
  await call(me, 'patch', '/farmer/me', { language: 'English' }).expect(200);
});
test('bills show the balance and open the private bill page', async () => {
  const b = await w.book(w.at(6, 9), w.at(6, 11));
  const make = (extra) =>
    M.Invoice.create({
      farmer: w.farmer._id,
      booking: b._id,
      subtotalPaise: 20000,
      totalPaise: 20000,
      issuedAt: new Date(),
      ...extra,
    });
  await make({ number: 'I-1', status: 'Partially Paid', paidPaise: 5000 });
  await make({ number: 'I-2', status: 'Draft' });
  await make({ number: 'I-3', status: 'Issued', farmer: other._id });
  const { body } = await get(me, '/farmer/bills').expect(200);
  expect(body.data).toMatchObject([{ number: 'I-1', balancePaise: 15000 }]);
  await post(visitor(), '/public/bills/view', {
    token: body.data[0].path.split('#')[1],
  }).expect(200);
  const home = await get(me, '/farmer/home').expect(200);
  expect(home.body.data).toMatchObject({ duePaise: 15000, openBills: 1 });
});
test('a Farmer account signs in with a password and opens only the portal', async () => {
  const password = 'Farmer-account-2026';
  const email = 'account@automation.test';
  const make = (extra) =>
    post(w.as.owner, '/users', {
      name: 'Neighbour',
      email,
      password,
      role: 'Farmer',
      ...extra,
    });
  await make({}).expect(422);
  await make({ role: 'Staff', farmer: other.id }).expect(422);
  await make({ farmer: other.id, employee: 'new' }).expect(422);
  const { body } = await make({ farmer: other.id }).expect(201);
  const path = '/users/' + body.data._id;
  await make({ farmer: other.id, email: 'second@automation.test' }).expect(409);
  expect(await M.Employee.countDocuments({ user: body.data._id })).toBe(0);
  await call(w.as.owner, 'put', path + '/permissions', {
    grants: ['bookings:read'],
    revokes: [],
  }).expect(409);
  const signIn = async () => {
    const agent = visitor();
    const first = await post(agent, '/auth/login', { email, password });
    const done = await post(agent, '/auth/verify-otp', {
      challengeId: first.body.data.challengeId,
      otp: deliveredCode(email),
    }).expect(200);
    expect(done.body.data).toEqual({ portal: '/farmer' });
    expect(done.headers['set-cookie'].join()).not.toContain('agri_session');
    return agent;
  };
  const agent = await signIn();
  expect((await get(agent, '/farmer/me')).body.data.name).toBe('Neighbour');
  await get(agent, '/auth/me').expect(401);
  await get(agent, '/bookings').expect(401);
  // Switched off: no session, no link and no password.
  await call(w.as.owner, 'patch', path, { active: false }).expect(200);
  await get(agent, '/farmer/me').expect(401);
  await post(w.as.staff, `/farmers/${other.id}/portal-access`).expect(409);
  await post(visitor(), '/auth/login', { email, password }).expect(403);
  await call(w.as.owner, 'patch', path, { active: true }).expect(200);
  await FarmerAccess.deleteMany({ farmer: other._id });
  const { LoginChallenge } = await import('../src/modules/auth/model.js');
  await LoginChallenge.deleteMany({});
  const again = await signIn();
  // Another role takes the customer's records away again.
  await call(w.as.owner, 'patch', path, { role: 'Staff' }).expect(200);
  await get(again, '/farmer/me').expect(401);
  expect((await M.User.findById(body.data._id)).farmer).toBeUndefined();
  await call(w.as.owner, 'patch', path, {
    role: 'Farmer',
    farmer: other.id,
  }).expect(200);
  await call(w.as.owner, 'delete', path).expect(200);
  await byLink(other);
});
replica('a farmer accepts the measured work and is billed once', async () => {
  await M.Booking.updateMany({}, { $set: { status: 'Cancelled' } });
  const b = await w.book(w.at(2, 9), w.at(2, 11));
  await post(w.as.manager, `/bookings/${b.id}/transition`, {
    action: 'confirm',
  }).expect(200);
  const equipment = await w.machine();
  await op(w.as.manager, 'allocate', {
    booking: b.id,
    employee: w.people.amar.employee.id,
    equipment: equipment.id,
    travelMinutes: 0,
  }).expect(201);
  await M.Booking.updateOne(
    { _id: b._id },
    {
      startAt: new Date(Date.now() - hour),
      endAt: new Date(Date.now() + 3 * hour),
    },
  );
  const job = await M.Job.findOne({ booking: b._id });
  const from = equipment.engineHours;
  await op(w.as.amar, 'start', { job: job.id, startReading: from }).expect(201);
  await op(w.as.amar, 'finish', { job: job.id, endReading: from + 2 }).expect(
    201,
  );
  const home = await get(me, '/farmer/home').expect(200);
  expect(home.body.data.coming).toEqual([]);
  expect(home.body.data.toConfirm).toMatchObject([
    {
      machines: [equipment.name],
      operator: 'amar',
      work: { quantity: 2, startReading: from, endReading: from + 2 },
    },
  ]);
  const { measurement } = home.body.data.toConfirm[0].work;
  const path = `/farmer/bookings/${b.id}/confirm-work`;
  await post(await byLink(other), path, { measurement, accepted: true }).expect(
    404,
  );
  await post(me, path, { measurement: b.id, accepted: true }).expect(409);
  const results = await Promise.all([
    post(me, path, { measurement, accepted: true }),
    post(me, path, { measurement, accepted: true }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const done = results.find((r) => r.status === 200).body.data;
  expect(done).toMatchObject({
    status: 'Completed',
    bill: { totalPaise: 20000, balancePaise: 20000 },
  });
  expect(await M.Invoice.countDocuments({ job: job._id })).toBe(1);
  expect(await M.JobMeasurement.findOne({ job: job._id })).toMatchObject({
    confirmedByName: 'Field customer',
  });
});
replica('two presses of the button make one request', async () => {
  const results = await Promise.all([
    post(me, '/farmer/bookings', wish({ startAt: w.at(8, 9).toISOString() })),
    post(me, '/farmer/bookings', wish({ startAt: w.at(8, 9).toISOString() })),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
});
