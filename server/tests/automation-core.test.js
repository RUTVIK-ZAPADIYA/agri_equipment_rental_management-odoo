import { afterAll, beforeAll, expect, test } from '@jest/globals';
import mongoose from 'mongoose';
import * as M from '../src/models/index.js';
import {
  AutomationEvent,
  AutomationRun,
  Delivery,
} from '../src/modules/automation/models.js';
import { emit, on } from '../src/modules/automation/eventDispatcher.js';
import {
  runDeliveries,
  runEvents,
} from '../src/modules/automation/automationEngine.js';
import { recordRun } from '../src/modules/automation/auditManager.js';
import { backoff, withLease } from '../src/modules/automation/retryManager.js';
import { emailFarmer } from '../src/modules/automation/notificationEngine.js';
import { notify } from '../src/services/notify.js';
import { mailbox } from './helpers/mailbox.js';
import { buildWorld, closeWorld } from './helpers/world.js';
// Automation needs transactions; standalone MongoDB keeps the manual workflow.
const replica =
  process.env.AGRI_EXPECT_TRANSACTIONS === 'true' ? test : test.skip;
let world;
beforeAll(async () => {
  world = await buildWorld();
});
afterAll(closeWorld);
const due = (model, id) =>
  model.updateOne({ _id: id }, { $set: { nextAt: new Date(0) } });

replica(
  'an event commits or rolls back with the change it reports',
  async () => {
    const work = (session) =>
      emit('test.rollback', world.farmer, { session, key: 'rollback' });
    await expect(
      mongoose.connection.transaction(async (session) => {
        await work(session);
        throw new Error('stop');
      }),
    ).rejects.toThrow('stop');
    expect(await AutomationEvent.countDocuments({ key: 'rollback' })).toBe(0);
    await mongoose.connection.transaction(work);
    await mongoose.connection.transaction(work);
    expect(await AutomationEvent.countDocuments({ key: 'rollback' })).toBe(1);
  },
);
replica('a failing handler is retried, then waits for a person', async () => {
  let calls = 0;
  on('test.failing', () => {
    calls += 1;
    throw new Error('broken step');
  });
  await emit('test.failing', world.farmer);
  await runEvents();
  const event = () => AutomationEvent.findOne({ type: 'test.failing' });
  let row = await event();
  expect(row).toMatchObject({ status: 'Queued', error: 'broken step' });
  expect(+row.nextAt).toBeGreaterThan(Date.now() + 30000);
  await runEvents();
  expect(calls).toBe(1);
  for (let i = 0; i < 7; i += 1) {
    await due(AutomationEvent, row._id);
    await runEvents();
  }
  row = await event();
  expect(row).toMatchObject({ status: 'Failed', attempts: 8 });
  expect(
    await M.Notification.countDocuments({
      event: 'automation.failed',
      user: world.people.manager.user._id,
    }),
  ).toBe(1);
  expect(backoff(1)).toBeLessThan(backoff(2));
});
replica('two workers never handle the same event', async () => {
  let calls = 0;
  on('test.once', async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  for (let i = 0; i < 10; i += 1) await emit('test.once', world.farmer);
  await Promise.all([runEvents(), runEvents(), runEvents()]);
  expect(calls).toBe(10);
});
replica('a lease lets one process in at a time', async () => {
  let open;
  const gate = new Promise((resolve) => (open = resolve));
  const first = withLease('pass', () => gate);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(await withLease('pass', () => 'second')).toEqual({ skipped: true });
  open('first');
  expect(await first).toEqual({ result: 'first' });
  expect(await withLease('pass', () => 'third')).toEqual({ result: 'third' });
});
replica('email waits in the queue, retries and hides its link', async () => {
  await runDeliveries();
  mailbox.messages.length = 0;
  await emailFarmer(world.farmer, 'job.confirm', {
    values: { service: 'Ploughing <b>', booking: 'BK-1' },
    facts: [['Measured', '2 hours']],
    secret: '/field-confirmation#top-secret',
    key: 'confirm:1',
  });
  await emailFarmer(world.farmer, 'job.confirm', { key: 'confirm:1' });
  const find = () => Delivery.findOne({ event: 'job.confirm' });
  expect(await Delivery.countDocuments({ event: 'job.confirm' })).toBe(1);
  expect(mailbox.messages).toHaveLength(0);
  mailbox.rejectMessages = true;
  await runDeliveries();
  mailbox.rejectMessages = false;
  let row = await find();
  expect(row.status).toBe('Failed');
  expect(JSON.stringify(row)).not.toContain('top-secret');
  await Delivery.updateOne(
    { _id: row._id },
    { $set: { status: 'Queued', nextAt: new Date(0) } },
  );
  await runDeliveries();
  row = await Delivery.findById(row._id).select('+secret');
  expect(row).toMatchObject({ status: 'Sent', attempts: 2 });
  expect(row.secret).toBeUndefined();
  expect(mailbox.messages).toHaveLength(1);
  expect(mailbox.messages[0].to).toBe(world.farmer.email);
  await runDeliveries();
  expect(mailbox.messages).toHaveLength(1);
});
replica(
  'Hindi farmers receive Hindi, and a muted message stays quiet',
  async () => {
    world.farmer.language = 'Hindi';
    await emailFarmer(world.farmer, 'booking.confirmed', {
      values: { service: 'Ploughing', booking: 'BK-2' },
    });
    world.farmer.language = 'English';
    const row = await Delivery.findOne({ event: 'booking.confirmed' });
    expect(row.subject).toContain('पक्की');
    await notify([world.people.amar.user._id], 'New duty', 'BK-2', {
      event: 'duty.assigned',
      key: 'duty:1',
    });
    await notify([world.people.amar.user._id], 'New duty', 'BK-2', {
      event: 'duty.assigned',
      key: 'duty:1',
    });
    expect(await Delivery.countDocuments({ event: 'duty.assigned' })).toBe(1);
    expect(await M.Notification.countDocuments({ title: 'New duty' })).toBe(1);
  },
);
replica('decisions are written once and cannot be changed', async () => {
  const run = {
    workflow: 'Test',
    decision: 'Chosen',
    status: 'Succeeded',
    key: 'one',
  };
  expect(await recordRun(run)).toBeTruthy();
  expect(await recordRun(run)).toBeNull();
  await expect(
    AutomationRun.updateOne({ key: 'one' }, { $set: { decision: 'x' } }),
  ).rejects.toThrow('cannot be changed');
});
