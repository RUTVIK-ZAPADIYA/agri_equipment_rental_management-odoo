import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from '@jest/globals';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { app } from '../src/app.js';
import * as M from '../src/models/index.js';
import { env } from '../src/config/env.js';
import { billToken } from '../src/modules/billing/bill.js';
import { deliver } from '../src/modules/automation/notificationEngine.js';
import { mailbox } from './helpers/mailbox.js';
import {
  buildWorld,
  call,
  closeWorld,
  get,
  op,
  post,
} from './helpers/world.js';
const replica =
  process.env.AGRI_EXPECT_TRANSACTIONS === 'true' ? test : test.skip;
const realFetch = globalThis.fetch;
let w;
/** What the pretend Razorpay holds. No test ever reaches the real one. */
let gateway;
const sign = (content, secret) =>
  createHmac('sha256', secret).update(content).digest('hex');
const answer = (body, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => body,
});
async function razorpay(url, { method, headers, body }) {
  const path = String(url).replace('https://api.razorpay.com/v1', '');
  if (path === String(url)) throw new Error('Unexpected address: ' + url);
  gateway.calls.push(method + ' ' + path);
  if (gateway.down) throw new Error('offline');
  if (
    headers.authorization !==
    'Basic ' + Buffer.from('rzp_test_key:key-secret').toString('base64')
  )
    return answer({}, 401);
  if (path === '/orders') {
    const order = { id: 'order_' + ++gateway.next, ...JSON.parse(body) };
    gateway.orders.push(order);
    return answer(order);
  }
  const [, kind, id, action] = path.split('/');
  if (kind === 'orders')
    return answer({
      items: gateway.payments.filter((p) => p.order_id === id),
    });
  const payment = gateway.payments.find((p) => p.id === id);
  if (action === 'capture') payment.status = 'captured';
  return payment ? answer({ ...payment }) : answer({ error: {} }, 400);
}
const charge = (order, extra = {}) => {
  const payment = {
    id: 'pay_' + ++gateway.next,
    order_id: order,
    status: 'captured',
    currency: 'INR',
    amount: gateway.orders.find((o) => o.id === order).amount,
    ...extra,
  };
  gateway.payments.push(payment);
  return payment;
};
const visitor = (path, body) =>
  post(request(app), '/public/bills' + path, body);
const report = (token, payment, secret = 'key-secret') => ({
  token,
  order: payment.order_id,
  payment: payment.id,
  signature: sign(`${payment.order_id}|${payment.id}`, secret),
});
const webhook = (
  payment,
  secret = 'hook-secret',
  event = 'payment.captured',
) => {
  const raw = JSON.stringify({
    event,
    payload: { payment: { entity: payment } },
  });
  return request(app)
    .post('/api/v1/payments/razorpay/webhook')
    .set('Content-Type', 'application/json')
    .set('X-Razorpay-Signature', sign(raw, secret))
    .send(raw);
};
let sequence = 0;
async function invoice(extra = {}) {
  const booking = await M.Booking.create({
    number: 'BILL-' + ++sequence,
    farmer: w.farmer._id,
    field: w.field._id,
    service: w.service._id,
    startAt: w.at(-2, 8),
    endAt: w.at(-2, 10),
    quantity: 2,
    agreedRatePaise: 50000,
    rateUnit: 'Hour',
    rateVersion: 1,
    status: 'Completed',
  });
  const made = await M.Invoice.create({
    number: 'INV-TEST-' + sequence,
    farmer: w.farmer._id,
    booking: booking._id,
    quantity: 2,
    unit: 'Hour',
    agreedRatePaise: 50000,
    subtotalPaise: 100000,
    totalPaise: 100000,
    status: 'Issued',
    issuedAt: new Date(),
    dueAt: w.at(7, 8),
    ...extra,
  });
  return { bill: made, token: billToken(made) };
}
const isPdf = (r) => {
  expect(r.headers['content-type']).toContain('application/pdf');
  expect(r.body.subarray(0, 5).toString()).toBe('%PDF-');
  expect(r.body.length).toBeGreaterThan(5000);
};
const binary = (r) =>
  r.buffer(true).parse((res, done) => {
    const parts = [];
    res.on('data', (c) => parts.push(c));
    res.on('end', () => done(null, Buffer.concat(parts)));
  });
beforeAll(async () => {
  w = await buildWorld();
});
afterAll(closeWorld);
beforeEach(() => {
  gateway = { calls: [], orders: [], payments: [], next: Date.now() };
  Object.assign(env, {
    RAZORPAY_KEY_ID: 'rzp_test_key',
    RAZORPAY_KEY_SECRET: 'key-secret',
    RAZORPAY_WEBHOOK_SECRET: 'hook-secret',
  });
  globalThis.fetch = razorpay;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});
replica('a bill opens only with its own private link', async () => {
  const { bill, token } = await invoice();
  const { body } = await visitor('/view', { token }).expect(200);
  expect(body.data).toMatchObject({
    number: bill.number,
    farmer: 'Field customer',
    balancePaise: 100000,
    online: true,
  });
  // Contact details stay out of a page that anyone with the link can open.
  expect(JSON.stringify(body.data)).not.toContain(w.farmer.phone);
  expect(JSON.stringify(body.data)).not.toContain(w.farmer.email);
  const other = await invoice();
  const mixed = bill.id + '.' + other.token.split('.')[1];
  for (const wrong of [mixed, token.slice(0, -2) + 'xx', bill.id, ''])
    await visitor('/view', { token: wrong }).expect(410);
  const draft = await invoice({ status: 'Draft' });
  await visitor('/view', { token: draft.token }).expect(404);
  isPdf(await binary(visitor('/pdf', { token })).expect(200));
  // The office opens the same page and file; the field team cannot.
  const link = await get(
    w.as.staff,
    `/operations/invoices/${bill.id}/link`,
  ).expect(200);
  expect(JSON.stringify(link.body.data)).toContain('/bill#' + token);
  const file = await binary(
    get(w.as.staff, `/operations/invoices/${bill.id}/pdf`),
  ).expect(200);
  isPdf(file);
  expect(file.headers['content-disposition']).toContain(bill.number + '.pdf');
  for (const what of ['link', 'pdf'])
    await get(w.as.amar, `/operations/invoices/${bill.id}/${what}`).expect(403);
});
replica('an online payment is checked, booked once and shown', async () => {
  const { bill, token } = await invoice();
  const { body } = await visitor('/pay', { token }).expect(201);
  expect(body.data).toMatchObject({ key: 'rzp_test_key', amountPaise: 100000 });
  expect(JSON.stringify(body.data)).not.toContain('key-secret');
  expect(gateway.orders[0]).toMatchObject({ amount: 100000, currency: 'INR' });
  // Pressing Pay again continues the same order.
  const again = await visitor('/pay', { token }).expect(201);
  expect(again.body.data.order).toBe(body.data.order);
  const payment = charge(body.data.order, { status: 'authorized' });
  await visitor('/paid', report(token, payment, 'guess')).expect(422);
  const other = await invoice();
  await visitor('/paid', report(other.token, payment)).expect(404);
  expect(await M.Payment.countDocuments({ invoice: bill.id })).toBe(0);
  // The browser, the webhook and a retry all report the same payment.
  const done = report(token, payment);
  const results = await Promise.all([
    visitor('/paid', done),
    webhook(payment),
    visitor('/paid', done),
  ]);
  expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
  expect(gateway.calls).toContain(`POST /payments/${payment.id}/capture`);
  const booked = await M.Payment.find({ invoice: bill.id });
  expect(booked).toHaveLength(1);
  expect(booked[0]).toMatchObject({
    amountPaise: 100000,
    method: 'Online',
    reference: payment.id,
  });
  expect(await M.Invoice.findById(bill.id)).toMatchObject({
    status: 'Paid',
    paidPaise: 100000,
  });
  await visitor('/pay', { token }).expect(409);
  const summary = await get(w.as.owner, '/operations/summary').expect(200);
  expect(summary.body.data.onlinePaise).toBe(100000);
});
replica('the webhook alone is enough, and must be signed', async () => {
  const { bill, token } = await invoice();
  const { body } = await visitor('/pay', { token }).expect(201);
  const payment = charge(body.data.order);
  await webhook(payment, 'wrong').expect(400);
  await webhook({ ...payment, order_id: 'order_elsewhere' }).expect(200);
  expect(await M.Payment.countDocuments({ invoice: bill.id })).toBe(0);
  await webhook({ ...payment, amount: 100 }).expect(409);
  await webhook(payment).expect(200);
  await webhook(payment, 'hook-secret', 'order.paid').expect(200);
  expect(await M.Payment.countDocuments({ invoice: bill.id })).toBe(1);
});
replica('money that nobody reported is found when the bill opens', async () => {
  const { bill, token } = await invoice();
  const { body } = await visitor('/pay', { token }).expect(201);
  charge(body.data.order);
  // Asking to pay again must not take the money twice.
  await visitor('/pay', { token }).expect(409);
  expect(gateway.orders).toHaveLength(1);
  expect((await M.Invoice.findById(bill.id)).status).toBe('Paid');
});
replica('an extra payment is kept for review, never hidden', async () => {
  const { bill, token } = await invoice();
  const { body } = await visitor('/pay', { token }).expect(201);
  await op(w.as.staff, 'payment', {
    invoice: bill.id,
    amountPaise: 60000,
    method: 'Cash',
    idempotencyKey: crypto.randomUUID(),
  }).expect(201);
  const payment = charge(body.data.order);
  await webhook(payment).expect(200);
  expect((await M.Invoice.findById(bill.id)).paidPaise).toBe(60000);
  expect(
    await M.PaymentOrder.findOne({ orderId: body.data.order }),
  ).toMatchObject({ status: 'Review', paymentId: payment.id });
  expect(
    await M.Notification.countDocuments({
      title: 'Refund an extra online payment',
      message: new RegExp(payment.id),
    }),
  ).toBeGreaterThan(0);
  // What is left can still be paid online.
  const next = await visitor('/pay', { token }).expect(201);
  expect(next.body.data.amountPaise).toBe(40000);
});
replica('bills still open when Razorpay is off or unreachable', async () => {
  const { token } = await invoice();
  await visitor('/pay', { token }).expect(201);
  gateway.down = true;
  await visitor('/view', { token }).expect(200);
  await visitor('/pay', { token }).expect(503);
  gateway.down = false;
  env.RAZORPAY_KEY_SECRET = 'mistyped';
  const wrong = await visitor('/pay', { token }).expect(503);
  expect(wrong.body.error.message).toContain('did not accept the keys');
  env.RAZORPAY_KEY_SECRET = '';
  const { body } = await visitor('/view', { token }).expect(200);
  expect(body.data.online).toBe(false);
  await visitor('/pay', { token }).expect(503);
});
replica('the invoice is emailed with its PDF and a link to pay', async () => {
  const { bill, token } = await invoice();
  const url = 'emailInvoice';
  mailbox.messages.length = 0;
  await op(w.as.amar, url, { invoice: bill.id }).expect(403);
  await op(w.as.staff, url, { invoice: bill.id }).expect(200);
  expect(mailbox.messages).toHaveLength(1);
  const { to, raw } = mailbox.messages[0];
  expect(to).toBe(w.farmer.email);
  expect(raw).toContain('Content-Type: application/pdf');
  expect(raw).toContain(bill.number + '.pdf');
  expect(raw).toContain(Buffer.from('%PDF-1').toString('base64').slice(0, 6));
  const plain = raw.replace(/=\r\n/g, '').replace(/=3D/g, '=');
  expect(plain).toContain('/bill#' + token);
  const draft = await invoice({ status: 'Draft' });
  await op(w.as.staff, url, { invoice: draft.bill.id }).expect(409);
  // The message sent by itself after a payment carries the same file.
  await op(w.as.staff, 'payment', {
    invoice: bill.id,
    amountPaise: 1000,
    method: 'Cash',
    idempotencyKey: crypto.randomUUID(),
  }).expect(201);
  mailbox.messages.length = 0;
  await deliver();
  const receipt = mailbox.messages.find((m) => m.to === w.farmer.email);
  expect(receipt.raw).toContain('Content-Type: application/pdf');
});
replica('company details are shared by everyone who bills', async () => {
  const details = {
    name: 'Kisan Seva',
    address: 'Main road',
    phone: '+91 98765 43210',
    email: 'office@agri.test',
    bankDetails: 'UPI kisan@upi',
    invoiceNote: 'Thank you',
  };
  await call(w.as.staff, 'put', '/business', details).expect(403);
  await call(w.as.owner, 'put', '/business', { name: '' }).expect(422);
  await call(w.as.owner, 'put', '/business', details).expect(200);
  const seen = await get(w.as.staff, '/business').expect(200);
  expect(seen.body.data).toMatchObject(details);
  await get(w.as.amar, '/business').expect(403);
  const { token } = await invoice();
  const { body } = await visitor('/view', { token }).expect(200);
  expect(body.data.business).toMatchObject({
    name: 'Kisan Seva',
    bankDetails: 'UPI kisan@upi',
  });
});
replica('people edit their own profile and picture', async () => {
  const me = w.as.amar;
  const profile = {
    name: 'Amar Patel',
    phone: '9876501234',
    bio: 'Combine specialist.\nSpeaks Gujarati.',
    jobTitle: 'Senior operator',
    dateOfBirth: '1990-05-04',
    pinCode: '360311',
    city: 'Gondal',
  };
  const saved = await call(me, 'patch', '/users/me', profile).expect(200);
  expect(saved.body.data).toMatchObject({
    ...profile,
    dateOfBirth: expect.any(String),
  });
  expect(saved.body.data.passwordHash).toBeUndefined();
  expect(await M.Employee.findOne({ user: saved.body.data._id })).toMatchObject(
    { name: 'Amar Patel', phone: '9876501234' },
  );
  const cleared = await call(me, 'patch', '/users/me', { bio: null }).expect(
    200,
  );
  expect(cleared.body.data.bio).toBeUndefined();
  for (const wrong of [
    { role: 'Owner' },
    { email: 'x@agri.test' },
    { pinCode: '12' },
    { dateOfBirth: '2999-01-01' },
    { name: '' },
  ])
    await call(me, 'patch', '/users/me', wrong).expect(422);
  const photo = (agent, data, name = 'me.png') =>
    agent
      .post('/api/v1/users/me/photo')
      .set('Origin', env.CLIENT_ORIGIN)
      .attach('image', data, name);
  const png = Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    Buffer.alloc(64),
  ]);
  await photo(me, Buffer.from('<svg onload="x">')).expect(422);
  await photo(me, Buffer.concat([png, Buffer.alloc(600 * 1024)])).expect(422);
  const added = await photo(me, png).expect(200);
  expect(added.body.data.photoAt).toBeTruthy();
  const path = `/users/${saved.body.data._id}/photo`;
  expect((await get(me, path).expect(200)).headers['content-type']).toBe(
    'image/png',
  );
  await get(w.as.owner, path).expect(200);
  await get(w.as.bina, path).expect(403);
  // Colleagues’ private details stay out of the team list.
  const team = await get(w.as.owner, '/users').expect(200);
  const row = team.body.data.items.find((u) => u._id === saved.body.data._id);
  expect(row.photoAt).toBeTruthy();
  expect(row.dateOfBirth).toBeUndefined();
  await call(me, 'delete', '/users/me/photo').expect(200);
  await get(me, path).expect(404);
});
replica('a booking says how far its field work has come', async () => {
  const { bill } = await invoice();
  const booking = await M.Booking.findById(bill.booking);
  const machine = await M.Equipment.create({
    name: 'Progress tractor',
    code: 'PROGRESS-1',
    category: w.category._id,
  });
  const employee = await M.Employee.create({
    name: 'Progress operator',
    phone: '9811111111',
    jobTitle: 'Operator',
  });
  const job = await M.Job.create({
    booking: booking._id,
    equipment: machine._id,
    employee: employee._id,
    status: 'Awaiting confirmation',
    startReading: 100,
    endReading: 102,
    workingHours: 2,
  });
  await M.JobMeasurement.create({
    job: job._id,
    quantity: 2,
    unit: 'Hour',
    recordedBy: employee._id,
  });
  const found = await get(
    w.as.owner,
    '/bookings?limit=20&work=Awaiting confirmation',
  );
  const item = found.body.data.items.find((b) => b._id === booking.id);
  expect(item.work).toBe('Awaiting confirmation');
  expect(
    found.body.data.items.every((b) => b.work === 'Awaiting confirmation'),
  ).toBe(true);
  const none = await get(w.as.owner, '/bookings?limit=20&work=Returned');
  expect(none.body.data.items).toEqual([]);
  const jobs = await get(w.as.owner, '/operations/jobs?limit=20');
  expect(
    jobs.body.data.items.find((j) => j._id === job.id).measured,
  ).toMatchObject({ quantity: 2, unit: 'Hour' });
});
