import { afterAll, beforeAll, beforeEach, expect, test } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { generateVAPIDKeys } from 'web-push';
import { env } from '../src/config/env.js';
import * as M from '../src/models/index.js';
import { PushDevice, PushMessage } from '../src/modules/automation/models.js';
import { deliverPush } from '../src/modules/automation/push.js';
import { transaction } from '../src/modules/operations/shared.js';
import { notify } from '../src/services/notify.js';
import { ensurePushEnv } from '../scripts/push-env.js';
import { buildWorld, closeWorld, get, op, post } from './helpers/world.js';
const replica =
  process.env.AGRI_EXPECT_TRANSACTIONS === 'true' ? test : test.skip;
let w;
beforeAll(async () => {
  w = await buildWorld();
});
afterAll(closeWorld);
beforeEach(async () => {
  const { publicKey, privateKey } = generateVAPIDKeys();
  env.VAPID_PUBLIC_KEY = publicKey;
  env.VAPID_PRIVATE_KEY = privateKey;
  await PushDevice.deleteMany({});
  await PushMessage.deleteMany({});
});
const device = (name) => ({
  endpoint: 'https://fcm.googleapis.com/fcm/send/' + name,
  keys: {
    p256dh: generateVAPIDKeys().publicKey,
    auth: randomBytes(16).toString('base64url'),
  },
});
const register = (name, who = 'amar') =>
  post(w.as[who], '/push/devices', device(name)).expect(201);
const tell = (who = 'amar', event = 'duty.assigned') =>
  notify([w.people[who].user._id], 'New job assignment', 'BK-1', {
    event,
    path: '/jobs/1',
  });
async function deliver(failure) {
  const sent = [];
  await deliverPush({
    send: async (to, payload) => {
      sent.push([to.endpoint.split('/').pop(), payload]);
      if (failure) throw Object.assign(new Error('refused'), failure);
    },
  });
  return sent;
}

test('a new job reaches every device of that operator, once', async () => {
  await register('phone');
  await register('tablet');
  await register('other', 'bina');
  await tell();
  await tell('amar', 'duty.instructions');
  const sent = await deliver();
  expect(sent.map(([name]) => name).sort()).toEqual(['phone', 'tablet']);
  expect(sent[0][1]).toMatchObject({
    title: 'New job assignment',
    message: 'BK-1',
    path: '/jobs/1',
  });
  expect(await deliver()).toEqual([]);
});

replica('assigning a booking queues a push for its operator', async () => {
  await register('phone');
  const machine = await w.machine();
  const booking = await w.book(w.at(2, 9), w.at(2, 11));
  await M.Booking.updateOne({ _id: booking._id }, { status: 'Confirmed' });
  await op(w.as.manager, 'allocate', {
    booking: booking.id,
    equipment: machine.id,
    travelMinutes: 0,
    employee: w.people.amar.employee.id,
  }).expect(201);
  const sent = await deliver();
  expect(sent).toHaveLength(1);
  expect(sent[0][1].message).toContain(booking.number);
});

replica('an assignment that is undone sends nothing', async () => {
  await register('phone');
  await expect(
    transaction(async (session) => {
      await notify([w.people.amar.user._id], 'New job', 'BK-2', {
        session,
        event: 'duty.assigned',
      });
      throw new Error('undone');
    }),
  ).rejects.toThrow('undone');
  expect(await deliver()).toEqual([]);
});

test('signing out ends notifications; a shared phone follows the last sign-in', async () => {
  const shared = device('shared');
  await post(w.as.amar, '/push/devices', shared).expect(201);
  await tell();
  await post(w.as.bina, '/push/devices', shared).expect(201);
  expect(await deliver()).toEqual([]);
  await tell('bina');
  const { user } = w.people.bina;
  await M.User.updateOne({ _id: user._id }, { $inc: { tokenVersion: 1 } });
  expect(await deliver()).toEqual([]);
  await M.User.updateOne({ _id: user._id }, { $inc: { tokenVersion: -1 } });
  expect(await PushMessage.countDocuments({ status: 'Skipped' })).toBe(2);
});

test('a failure is repeated later; a withdrawn device is forgotten', async () => {
  await register('phone');
  await tell();
  expect(await deliver({ statusCode: 503 })).toHaveLength(1);
  expect(await PushMessage.findOne()).toMatchObject({ status: 'Queued' });
  await PushMessage.updateMany({}, { nextAt: new Date(0) });
  expect(await deliver({ statusCode: 410 })).toHaveLength(1);
  expect(await PushMessage.findOne()).toMatchObject({ status: 'Failed' });
  expect(await PushDevice.countDocuments()).toBe(0);
});

test('only browser push services and complete keys are accepted', async () => {
  const good = device('x');
  for (const endpoint of [
    'http://fcm.googleapis.com/x',
    'https://127.0.0.1/x',
    'https://fcm.googleapis.com.evil.test/x',
    'https://fcm.googleapis.com:8080/x',
    'https://evil.test/fcm.googleapis.com',
  ])
    await post(w.as.amar, '/push/devices', { ...good, endpoint }).expect(422);
  await post(w.as.amar, '/push/devices', {
    ...good,
    keys: { ...good.keys, auth: 'short' },
  }).expect(422);
  expect(await PushDevice.countDocuments()).toBe(0);
});

test('without keys push is off and everything else still works', async () => {
  await register('phone');
  env.VAPID_PRIVATE_KEY = '';
  const { body } = await get(w.as.amar, '/push/key').expect(200);
  expect(body.data.publicKey).toBeNull();
  await post(w.as.amar, '/push/devices', device('y')).expect(503);
  await tell();
  expect(await PushMessage.countDocuments()).toBe(0);
});

test('the key script fills empty lines and never replaces keys', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'agri-push-'));
  const file = path.join(dir, 'env');
  await writeFile(file, 'PORT=1\nVAPID_PUBLIC_KEY=\nVAPID_PRIVATE_KEY=\nA=2\n');
  expect(await ensurePushEnv(file)).toBe(true);
  const content = await readFile(file, 'utf8');
  expect(content).toMatch(/^PORT=1\nA=2\n/);
  expect(content.match(/^VAPID_\w+=[\w-]+$/gm)).toHaveLength(2);
  expect(await ensurePushEnv(file)).toBe(false);
  expect(await readFile(file, 'utf8')).toBe(content);
  await rm(dir, { recursive: true });
});
