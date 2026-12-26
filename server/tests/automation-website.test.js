import { afterAll, beforeAll, expect, test } from '@jest/globals';
import request from 'supertest';
import { app } from '../src/app.js';
import * as M from '../src/models/index.js';
import { processQueue } from '../src/modules/automation/allocationEngine.js';
import { runDeliveries } from '../src/modules/automation/automationEngine.js';
import { Delivery, PublicRequest } from '../src/modules/automation/models.js';
import { mailbox } from './helpers/mailbox.js';
import { buildWorld, closeWorld, post } from './helpers/world.js';
const replica =
  process.env.AGRI_EXPECT_TRANSACTIONS === 'true' ? test : test.skip;
let w;
const visitor = () => request.agent(app);
beforeAll(async () => {
  w = await buildWorld();
  await w.machine();
});
afterAll(closeWorld);
const form = (extra = {}) => ({
  name: 'Someone',
  phone: '+91 98888 88888',
  service: w.service.id,
  startAt: w.at(1, 10).toISOString(),
  ...extra,
});
test('an unknown visitor becomes an inquiry for the office', async () => {
  const { body } = await post(visitor(), '/public/requests', {
    ...form({ phone: '7000000001' }),
    notes: 'Five acres of wheat',
  }).expect(202);
  expect(body.data).toEqual({ received: true });
  expect(await M.Task.findOne({ channel: 'Website' })).toMatchObject({
    kind: 'Farmer inquiry',
    status: 'Open',
  });
  expect(await M.Booking.countDocuments()).toBe(0);
  expect(
    await M.Notification.countDocuments({
      user: w.people.staff.user._id,
      title: 'New website request',
    }),
  ).toBe(1);
  await post(visitor(), '/public/requests', form({ role: 'Owner' })).expect(
    422,
  );
});
replica('a registered farmer confirms by email and is booked', async () => {
  await runDeliveries();
  mailbox.messages.length = 0;
  const { body } = await post(visitor(), '/public/requests', form()).expect(
    202,
  );
  // The same answer as for a stranger.
  expect(body.data).toEqual({ received: true });
  await runDeliveries();
  const mail = mailbox.messages.find((m) => m.to === w.farmer.email);
  const token = mail.raw
    .replace(/=\r\n/g, '')
    .match(/rental-request#([\w-]{43})/)[1];
  expect(await Delivery.findOne({ event: 'request.link' })).toMatchObject({
    status: 'Sent',
  });
  const seen = await post(visitor(), '/public/requests/preview', {
    token,
  }).expect(200);
  expect(seen.body.data.fields).toHaveLength(1);
  expect(JSON.stringify(seen.body)).not.toContain(w.farmer.phone);
  const answer = {
    token,
    field: w.field.id,
    startAt: w.at(1, 10).toISOString(),
    quantity: 2,
  };
  // Pressing the button twice books once.
  const results = await Promise.all([
    post(visitor(), '/public/requests/confirm', answer),
    post(visitor(), '/public/requests/confirm', answer),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 410]);
  expect(await M.Booking.countDocuments()).toBe(1);
  await processQueue();
  const booking = await M.Booking.findOne();
  expect(booking).toMatchObject({
    source: 'Website',
    status: 'Confirmed',
    allocated: true,
  });
  expect(booking.endAt - booking.startAt).toBe(2 * 3600000);
  const row = await PublicRequest.findOne({ status: 'Booked' });
  expect(await M.Task.findById(row.task)).toMatchObject({ status: 'Done' });
  await post(visitor(), '/public/requests/preview', {
    token: 'x'.repeat(43),
  }).expect(410);
});
test('one number cannot flood the office', async () => {
  const send = () =>
    post(visitor(), '/public/requests', form({ phone: '7000000002' }));
  for (let i = 0; i < 5; i += 1) await send().expect(202);
  await send().expect(429);
});
