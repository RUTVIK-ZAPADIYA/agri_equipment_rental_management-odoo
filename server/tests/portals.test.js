import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { app } from '../src/app.js';
import * as M from '../src/models/index.js';
import { env } from '../src/config/env.js';
import { connectDatabase } from '../src/config/db.js';
import { raiseAlerts } from '../src/modules/operations/alerts.js';
import { deliveredCode, closeMailbox } from './helpers/mailbox.js';
const password = 'Portal-test-password-2026';
const as = {};
const people = {};
const hour = 3600000;
let farmer, field, village, service, category;
const call = (agent, method, path, body, headers = {}) =>
  agent[method]('/api/v1' + path)
    .set('Origin', env.CLIENT_ORIGIN)
    .set(headers)
    .send(body);
const post = (agent, path, body, headers) =>
  call(agent, 'post', path, body, headers);
const op = (agent, name, body, headers) =>
  post(agent, '/operations/' + name, body, headers);
const get = (agent, path) => agent.get('/api/v1' + path);
async function signIn(email) {
  const agent = request.agent(app);
  const first = await post(agent, '/auth/login', { email, password });
  const session = await post(agent, '/auth/verify-otp', {
    challengeId: first.body.data.challengeId,
    otp: deliveredCode(email),
  }).expect(200);
  return { agent, session: session.body.data };
}
async function account(role, name = role.toLowerCase()) {
  const email = name + '@portal.test';
  const user = await M.User.create({
    name,
    email,
    role,
    passwordHash: await bcrypt.hash(password, 4),
  });
  const { agent, session } = await signIn(email);
  return { user, agent, session };
}
beforeAll(async () => {
  await connectDatabase();
  for (const role of ['Owner', 'Manager', 'Staff', 'Operator', 'Mechanic']) {
    const one = await account(role);
    as[role.toLowerCase()] = one.agent;
    people[role.toLowerCase()] = one;
  }
  for (const role of ['Operator', 'Mechanic'])
    people[role.toLowerCase()].employee = await M.Employee.create({
      name: role + ' one',
      phone: '9999999999',
      jobTitle: role,
      user: people[role.toLowerCase()].user._id,
      hourlyRatePaise: 12345,
    });
  village = await M.Village.create({
    name: 'Gondal',
    district: 'Rajkot',
    state: 'Gujarat',
    latitude: 21.96,
    longitude: 70.8,
  });
  farmer = await M.Farmer.create({
    name: 'Field customer',
    phone: '9888888888',
    village: village._id,
  });
  field = await M.Field.create({
    farmer: farmer._id,
    village: village._id,
    areaAcres: 10,
    identifier: 'North',
    location: 'Behind the school',
  });
  category = await M.EquipmentCategory.create({ name: 'Tractor' });
  service = await M.RentalService.create({
    name: 'Rotavator work',
    unit: 'Hour',
    currentRatePaise: 10000,
    categories: [category._id],
  });
});
afterAll(async () => {
  if (mongoose.connection.name?.startsWith('agri_test_'))
    await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await closeMailbox();
});
const machine = () =>
  M.Equipment.create({
    name: 'Tractor',
    category: category._id,
    code: new mongoose.Types.ObjectId().toString(),
    engineHours: 100,
    purchaseCostPaise: 90000000,
  });
async function booking(agent = as.staff) {
  const { body } = await post(agent, '/bookings', {
    farmer: farmer.id,
    field: field.id,
    service: service.id,
    startAt: new Date(Date.now() + hour).toISOString(),
    endAt: new Date(Date.now() + 5 * hour).toISOString(),
    quantity: 2,
  }).expect(201);
  return body.data;
}
/** A real job, created through the booking and dispatch APIs, whose window is open. */
async function assigned(extra = {}, window = [-4 * hour, 4 * hour]) {
  const b = await booking();
  await post(as.manager, `/bookings/${b._id}/transition`, {
    action: 'confirm',
  }).expect(200);
  // Work from earlier tests must not count as an overlapping assignment.
  await M.OperatorAssignment.updateMany({}, { $set: { status: 'Released' } });
  await M.Job.updateMany(
    { status: { $in: ['Scheduled', 'In Progress'] } },
    { $set: { status: 'Cancelled' } },
  );
  const equipment = extra.equipment || (await machine()).id;
  await op(as.manager, 'allocate', {
    booking: b._id,
    employee: people.operator.employee.id,
    travelMinutes: 0,
    ...extra,
    equipment,
  }).expect(201);
  await M.Booking.updateOne(
    { _id: b._id },
    {
      $set: {
        startAt: new Date(Date.now() + window[0]),
        endAt: new Date(Date.now() + window[1]),
      },
    },
  );
  const job = await M.Job.findOne({ booking: b._id, status: 'Scheduled' });
  return { b, job: job.id, equipment };
}
async function farmerConfirms(agent, job) {
  const link = await post(
    agent,
    `/operations/jobs/${job}/confirmation-link`,
    {},
  ).expect(200);
  await post(request(app), '/field-confirmation/confirm', {
    token: link.body.data.token,
    name: 'Field customer',
    accepted: true,
  }).expect(200);
}
const replica =
  process.env.AGRI_EXPECT_TRANSACTIONS === 'true' ? test : test.skip;

describe('Roles and portals', () => {
  test('each role signs in with its own permissions', () => {
    expect(people.owner.session.permissions).toEqual(['*']);
    expect(people.manager.session.permissions).toContain('dispatch:write');
    expect(people.manager.session.permissions).not.toContain('accounts:write');
    expect(people.manager.session.permissions).not.toContain('users:write');
    expect(people.staff.session.permissions).not.toContain('dispatch:write');
    expect(people.operator.session.permissions.sort()).toEqual([
      'jobs:work',
      'maintenance:report',
    ]);
    expect(people.mechanic.session.permissions).not.toContain('jobs:work');
  });
  test('a portal answers only its own role, and the Owner', async () => {
    const portals = ['manager', 'staff', 'operator', 'mechanic'];
    for (const portal of portals) {
      for (const role of portals)
        expect([
          portal,
          role,
          (await get(as[role], '/portal/' + portal)).status,
        ]).toEqual([portal, role, role === portal ? 200 : 403]);
      await get(as.owner, '/portal/' + portal).expect(200);
      await get(request(app), '/portal/' + portal).expect(401);
    }
  });
  test('restricted endpoints refuse roles without the permission', async () => {
    const refused = {
      operator: [
        '/farmers',
        '/bookings',
        '/dashboard',
        '/users',
        '/operations/invoices',
        '/operations/payments',
        '/operations/reports?report=bookings&period=day&from=2026-01-01&to=2026-01-02',
        '/operations/employees',
        '/operations/auditLog',
        '/rental-services',
      ],
      mechanic: ['/farmers', '/bookings', '/operations/jobs', '/users'],
      staff: ['/users', '/operations/employees', '/operations/jobs'],
      manager: ['/dashboard', '/operations/summary', '/operations/auditLog'],
    };
    for (const [role, paths] of Object.entries(refused))
      for (const path of paths)
        expect([role, path, (await get(as[role], path)).status]).toEqual([
          role,
          path,
          403,
        ]);
  });
  test('sensitive amounts are removed for people who do not need them', async () => {
    const e = await machine();
    const seen = await get(as.mechanic, '/equipment/' + e.id).expect(200);
    expect(seen.body.data.purchaseCostPaise).toBeUndefined();
    const listed = await get(as.staff, '/equipment').expect(200);
    expect(JSON.stringify(listed.body)).not.toContain('purchaseCostPaise');
    const staff = await get(as.manager, '/operations/employees').expect(200);
    expect(JSON.stringify(staff.body)).not.toContain('hourlyRatePaise');
    const url =
      '/operations/reports?period=month&from=2026-01-01&to=2099-01-01&report=';
    const machines = await get(as.manager, url + 'machines').expect(200);
    expect(JSON.stringify(machines.body)).not.toContain('Paise');
    await get(as.manager, url + 'revenue').expect(403);
  });
  test('people are offered only for work they can do', async () => {
    const people = async (path) =>
      (await get(as.manager, path).expect(200)).body.data.items;
    const mechanics = await people(
      '/operations/employees?jobTitle=Mechanic&active=true&limit=100',
    );
    expect(mechanics.length).toBeGreaterThan(0);
    expect(mechanics.every((e) => e.jobTitle === 'Mechanic' && e.active)).toBe(
      true,
    );
    const workers = await people('/users?can=tasks:work&limit=100');
    const roles = new Set(workers.map((u) => u.role));
    expect(roles).toContain('Staff');
    for (const role of ['Operator', 'Mechanic', 'Farmer'])
      expect(roles).not.toContain(role);
    const operators = await people('/users?role=Operator&limit=100');
    expect(operators.every((u) => u.role === 'Operator')).toBe(true);
  });
  test('staff register farmers but cannot deactivate them', async () => {
    const { body } = await post(as.staff, '/farmers', {
      name: 'New farmer',
      phone: '9777777777',
      village: village.id,
    }).expect(201);
    await call(as.staff, 'delete', '/farmers/' + body.data._id).expect(403);
    await call(as.manager, 'delete', '/farmers/' + body.data._id).expect(200);
  });
});

describe('Accounts and permissions', () => {
  const permissions = (agent, user, grants, revokes = []) =>
    call(agent, 'put', `/users/${user}/permissions`, { grants, revokes });
  replica(
    'the Owner creates an account with its employee record and sees activity',
    async () => {
      const details = {
        name: 'Second operator',
        email: 'second@portal.test',
        phone: '9666666666',
        password,
        role: 'Operator',
        employee: 'new',
      };
      await post(as.owner, '/users', { ...details, phone: '' }).expect(422);
      const { body } = await post(as.owner, '/users', details).expect(201);
      const user = body.data._id;
      expect(await M.Employee.countDocuments({ user })).toBe(1);
      await call(as.owner, 'patch', '/users/' + user, {
        employee: 'new',
      }).expect(409);
      expect(await M.Employee.countDocuments({ user })).toBe(1);
      await signIn(details.email);
      const read = await get(as.owner, '/users/' + user).expect(200);
      expect(read.body.data.employee.jobTitle).toBe('Operator');
      expect(read.body.data.permissions).toContain('jobs:work');
      const seen = await get(as.owner, `/users/${user}/activity`).expect(200);
      expect(seen.body.data.lastLoginAt).toBeTruthy();
      expect(seen.body.data.entries.map((e) => e.action)).toContain('login');
      // Activity can include payments, so seeing the team list is not enough.
      await get(as.manager, `/users/${user}/activity`).expect(403);
    },
  );
  replica('an existing employee is linked instead of duplicated', async () => {
    const employee = await M.Employee.create({
      name: 'Known mechanic',
      phone: '9555555555',
      jobTitle: 'Mechanic',
    });
    const details = {
      name: 'Known mechanic',
      email: 'known@portal.test',
      password,
      employee: employee.id,
    };
    await post(as.owner, '/users', { ...details, role: 'Operator' }).expect(
      409,
    );
    const { body } = await post(as.owner, '/users', {
      ...details,
      role: 'Mechanic',
    }).expect(201);
    expect(String((await M.Employee.findById(employee.id)).user)).toBe(
      body.data._id,
    );
    await post(as.owner, '/users', {
      ...details,
      email: 'other@portal.test',
      role: 'Mechanic',
    }).expect(409);
  });
  test('grants and withdrawals apply to the next request and are audited', async () => {
    const { agent, user } = await account('Staff', 'cashier');
    await get(agent, '/operations/invoices').expect(200);
    await permissions(
      as.owner,
      user.id,
      ['parts:read'],
      ['billing:write'],
    ).expect(200);
    await get(agent, '/operations/invoices').expect(403);
    await get(agent, '/operations/partsAvailable').expect(200);
    const log = await M.AuditLog.findOne({
      resourceId: user._id,
      action: 'change permissions',
    });
    expect(log.role).toBe('Owner');
    expect(log.before.removed).toEqual(['billing:write']);
    expect(log.after.added).toEqual(['parts:read']);
    // Without billing, the farmer profile carries no balances or payments.
    const history = await get(agent, `/farmers/${farmer.id}/history`);
    expect(history.body.data.outstandingPaise).toBeUndefined();
    expect(history.body.data.invoices).toBeUndefined();
  });
  test('nobody but an authorised administrator changes permissions', async () => {
    for (const role of ['manager', 'staff', 'operator', 'mechanic']) {
      const own = people[role].user.id;
      await permissions(as[role], own, ['accounts:write']).expect(403);
      await call(as[role], 'patch', '/users/' + own, { role: 'Owner' }).expect(
        403,
      );
    }
    // Permission fields are not accepted through ordinary account editing.
    await call(as.owner, 'patch', '/users/' + people.staff.user.id, {
      permissionGrants: ['accounts:write'],
    }).expect(422);
  });
  test('a delegated administrator cannot escalate or take over stronger accounts', async () => {
    const { agent, user } = await account('Manager', 'delegate');
    const target = await account('Staff', 'target');
    await permissions(as.owner, user.id, [
      'users:write',
      'users:permissions',
    ]).expect(200);
    await permissions(agent, target.user.id, ['parts:read']).expect(200);
    await permissions(agent, target.user.id, ['accounts:write']).expect(403);
    await permissions(agent, target.user.id, ['users:write']).expect(403);
    await permissions(agent, user.id, ['accounts:write']).expect(403);
    await permissions(agent, people.owner.user.id, []).expect(409);
    const patch = (id, body) => call(agent, 'patch', '/users/' + id, body);
    await patch(people.owner.user.id, { password }).expect(403);
    await patch(target.user.id, { role: 'Owner' }).expect(403);
    await patch(user.id, { role: 'Staff' }).expect(403);
    await post(agent, '/users', {
      name: 'Shadow',
      email: 'shadow@portal.test',
      password,
      role: 'Owner',
    }).expect(403);
    await call(agent, 'delete', '/users/' + people.owner.user.id).expect(403);
    await patch(target.user.id, { name: 'Renamed' }).expect(200);
  });
  test('a role change drops extra permissions', async () => {
    const { user } = await account('Staff', 'moves');
    await permissions(as.owner, user.id, ['reports:read']).expect(200);
    await call(as.owner, 'patch', '/users/' + user.id, {
      role: 'Mechanic',
    }).expect(200);
    expect((await M.User.findById(user.id)).permissionGrants).toHaveLength(0);
  });
  test('audit entries cannot be changed or removed', async () => {
    const log = await M.AuditLog.findOne();
    await expect(
      M.AuditLog.updateOne({ _id: log._id }, { action: 'x' }),
    ).rejects.toThrow('cannot be changed');
    await expect(M.AuditLog.deleteMany({})).rejects.toThrow(
      'cannot be changed',
    );
    log.action = 'x';
    await expect(log.save()).rejects.toThrow('cannot be changed');
    expect(
      (await call(as.owner, 'delete', '/operations/auditLog')).status,
    ).toBe(404);
  });
});

describe('Operator job execution', () => {
  replica('operators receive only their own work, without prices', async () => {
    const { job } = await assigned({ instructions: 'Use the north gate' });
    const { body } = await get(as.operator, '/portal/operator').expect(200);
    const mine = body.data.jobs.find((j) => j._id === job);
    expect(mine).toMatchObject({
      status: 'Scheduled',
      farmer: { name: 'Field customer', phone: '9888888888' },
      village: { name: 'Gondal', latitude: 21.96 },
      field: { identifier: 'North', location: 'Behind the school' },
      expectedQuantity: 2,
      instructions: 'Use the north gate',
    });
    expect(JSON.stringify(body)).not.toMatch(/Paise|discount|invoice/i);
    const other = await account('Operator', 'other-operator');
    await M.Employee.create({
      name: 'Other',
      phone: '9444444444',
      jobTitle: 'Operator',
      user: other.user._id,
    });
    const theirs = await get(other.agent, '/portal/operator').expect(200);
    expect(theirs.body.data.jobs).toEqual([]);
    await op(other.agent, 'start', { job, startReading: 100 }).expect(404);
  });
  replica('operators cannot dispatch, price, bill or verify', async () => {
    const { job, b, equipment } = await assigned();
    const id = new mongoose.Types.ObjectId().toString();
    for (const [name, body] of [
      [
        'allocate',
        { booking: b._id, equipment, employee: id, travelMinutes: 0 },
      ],
      ['release', { booking: b._id, reason: 'x' }],
      ['verifyJob', { job, decision: 'Approve' }],
      ['instruct', { job, message: 'x' }],
      ['payment', {}],
      ['stock', {}],
    ])
      expect([name, (await op(as.operator, name, body)).status]).toEqual([
        name,
        403,
      ]);
    await call(as.operator, 'patch', '/equipment/' + equipment, {
      name: 'x',
    }).expect(403);
    await op(as.operator, 'start', {
      job,
      startReading: 100,
      equipment,
    }).expect(422);
  });
  replica(
    'full workflow with verification bills only after approval',
    async () => {
      const { job, b, equipment } = await assigned({
        requiresVerification: true,
      });
      await op(as.operator, 'start', { job, startReading: 99 }).expect(422);
      await op(as.operator, 'start', { job, startReading: 100 }).expect(201);
      await op(as.operator, 'progress', { job }).expect(422);
      await op(as.operator, 'progress', {
        job,
        areaAcres: 1,
        notes: 'Half done',
      }).expect(201);
      await op(as.operator, 'finish', {
        job,
        endReading: 109,
        areaAcres: 2,
      }).expect(201);
      // A completed job cannot be reopened by its operator.
      await op(as.operator, 'finish', {
        job,
        endReading: 120,
        areaAcres: 9,
      }).expect(409);
      await farmerConfirms(as.operator, job);
      expect((await M.Job.findById(job)).status).toBe('Awaiting verification');
      expect(await M.Invoice.countDocuments({ job })).toBe(0);
      expect(
        await M.Notification.countDocuments({
          user: people.manager.user._id,
          title: 'Job pending verification',
        }),
      ).toBeGreaterThan(0);
      await op(as.manager, 'verifyJob', { job, decision: 'Return' }).expect(
        422,
      );
      await op(as.manager, 'verifyJob', {
        job,
        decision: 'Return',
        note: 'Meter shows 102',
      }).expect(201);
      await op(as.operator, 'resubmit', {
        job,
        endReading: 102,
        areaAcres: 2,
        revision: 0,
      }).expect(409);
      await op(as.operator, 'resubmit', {
        job,
        endReading: 102,
        areaAcres: 2,
        revision: 1,
      }).expect(201);
      expect((await M.Equipment.findById(equipment)).engineHours).toBe(102);
      const change = await M.AuditLog.findOne({ action: 'resubmit' });
      expect([change.before.endReading, change.after.endReading]).toEqual([
        109, 102,
      ]);
      await farmerConfirms(as.operator, job);
      await op(as.manager, 'verifyJob', { job, decision: 'Approve' }).expect(
        201,
      );
      const invoice = await M.Invoice.findOne({ job });
      expect(invoice.totalPaise).toBe(20000);
      expect(await M.Invoice.countDocuments({ job })).toBe(1);
      expect((await M.Booking.findById(b._id)).status).toBe('Completed');
      await op(as.manager, 'verifyJob', { job, decision: 'Approve' }).expect(
        409,
      );
    },
  );
  replica(
    'jobs without a verification requirement still complete at once',
    async () => {
      const { job } = await assigned();
      await op(as.operator, 'start', { job, startReading: 100 }).expect(201);
      await op(as.operator, 'finish', {
        job,
        endReading: 101,
        areaAcres: 1,
      }).expect(201);
      await farmerConfirms(as.operator, job);
      expect((await M.Job.findById(job)).status).toBe('Completed');
      expect(await M.Invoice.countDocuments({ job })).toBe(1);
    },
  );
  replica('required photographs are enforced by the server', async () => {
    const { job } = await assigned({ photosRequired: true });
    await op(as.operator, 'start', { job, startReading: 100 }).expect(201);
    const finish = { job, endReading: 101, areaAcres: 1 };
    await op(as.operator, 'finish', finish).expect(422);
    const key = randomUUID();
    await M.Job.updateOne(
      { _id: job },
      { $push: { photos: 'https://img.test/1.jpg', photoKeys: key } },
    );
    // A retry of an upload that already arrived succeeds without storing it again.
    const again = await as.operator
      .post(`/api/v1/operations/jobs/${job}/photos`)
      .set('Origin', env.CLIENT_ORIGIN)
      .set('X-Operation-Id', key)
      .attach('image', Buffer.from([255, 216, 255, 0]), 'a.jpg')
      .expect(200);
    expect(again.body.replayed).toBe(true);
    expect(again.body.data.photos).toHaveLength(1);
    await op(as.operator, 'finish', finish).expect(201);
  });
});

describe('Offline submissions', () => {
  const sent = (key, at = new Date()) => ({
    'X-Operation-Id': key,
    'X-Device-Time': at.toISOString(),
  });
  replica('repeated and simultaneous sends are applied once', async () => {
    const { job } = await assigned();
    const start = { job, startReading: 100 };
    const key = randomUUID();
    const results = await Promise.all(
      [1, 2, 3].map(() => op(as.operator, 'start', start, sent(key))),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 201]);
    const progress = { job, areaAcres: 1 };
    const next = randomUUID();
    await op(as.operator, 'progress', progress, sent(next)).expect(201);
    const replay = await op(as.operator, 'progress', progress, sent(next));
    expect(replay.status).toBe(200);
    expect(replay.body.replayed).toBe(true);
    expect((await M.Job.findById(job)).progress).toHaveLength(1);
    await op(as.operator, 'progress', { job, areaAcres: 5 }, sent(next)).expect(
      409,
    );
    await op(as.manager, 'progress', progress, sent(next)).expect(409);
    await op(as.operator, 'progress', progress, {
      'X-Operation-Id': 'nonsense',
    }).expect(422);
  });
  replica(
    'work recorded offline keeps its real time and is always verified',
    async () => {
      // The window ended an hour ago; the work happened inside it.
      const { job } = await assigned({}, [-5 * hour, -1 * hour]);
      const at = (h) => new Date(Date.now() + h * hour).toISOString();
      await op(as.operator, 'start', { job, startReading: 100 }).expect(409);
      await op(
        as.operator,
        'start',
        { job, startReading: 100, occurredAt: at(-4), revision: 0 },
        sent(randomUUID()),
      ).expect(201);
      await op(
        as.operator,
        'finish',
        { job, endReading: 102, areaAcres: 2, occurredAt: at(-6) },
        sent(randomUUID()),
      ).expect(422);
      await op(
        as.operator,
        'finish',
        { job, endReading: 102, areaAcres: 2, occurredAt: at(-2) },
        sent(randomUUID()),
      ).expect(201);
      const row = await M.Job.findById(job);
      expect(row.requiresVerification).toBe(true);
      expect(row.recordedOffline).toBe(true);
      expect(Math.round((row.completedAt - row.startedAt) / hour)).toBe(2);
    },
  );
  replica(
    'a wrong device clock is corrected from the elapsed time',
    async () => {
      const { job } = await assigned();
      const wrong = (h) => new Date(Date.now() - 30 * 24 * hour + h * hour);
      await op(
        as.operator,
        'start',
        { job, startReading: 100, occurredAt: wrong(-1).toISOString() },
        sent(randomUUID(), wrong(0)),
      ).expect(201);
      const row = await M.Job.findById(job);
      expect(Math.round((Date.now() - row.startedAt) / 60000)).toBe(60);
    },
  );
  replica('a job cancelled by the office is never overwritten', async () => {
    const { job, b } = await assigned();
    await op(as.manager, 'release', {
      booking: b._id,
      reason: 'Heavy rain',
    }).expect(201);
    const late = await op(
      as.operator,
      'start',
      { job, startReading: 100, revision: 0 },
      sent(randomUUID()),
    ).expect(409);
    expect(late.body.error.message).toContain('Cancelled');
    expect((await M.Job.findById(job)).status).toBe('Cancelled');
    expect(
      await M.Notification.exists({
        user: people.operator.user._id,
        title: 'Job cancelled',
      }),
    ).toBeTruthy();
  });
});

describe('Mechanic workflow', () => {
  replica(
    'breakdown is reported, accepted, repaired, supplied and approved',
    async () => {
      const { job, equipment } = await assigned();
      await op(as.operator, 'reportBreakdown', {
        equipment,
        description: 'x',
      }).expect(404);
      await op(as.operator, 'start', { job, startReading: 100 }).expect(201);
      const report = await op(as.operator, 'reportBreakdown', {
        job,
        description: 'Hydraulic leak',
        machineDown: true,
      }).expect(201);
      const record = report.body.data._id;
      await op(as.operator, 'finish', {
        job,
        endReading: 101,
        areaAcres: 1,
      }).expect(201);
      // A broken machine does not go back to the available fleet.
      expect((await M.Equipment.findById(equipment)).status).toBe(
        'Out of Service',
      );
      const board = await get(as.mechanic, '/portal/mechanic').expect(200);
      expect(board.body.data.lists.reports.map((r) => r._id)).toContain(record);
      await op(as.mechanic, 'beginRepair', { record }).expect(409);
      await op(as.mechanic, 'acceptRepair', { record }).expect(201);
      await op(as.mechanic, 'beginRepair', { record }).expect(201);
      await op(as.mechanic, 'inspectRepair', {
        record,
        note: 'Seal is worn',
        engineHours: 50,
      }).expect(422);
      await op(as.mechanic, 'inspectRepair', {
        record,
        note: 'Seal is worn',
        engineHours: 101.5,
      }).expect(201);
      await op(as.mechanic, 'logRepair', {
        record,
        note: 'Replaced seal',
      }).expect(201);
      const part = await M.SparePart.create({
        sku: 'SEAL-' + randomUUID().slice(0, 6),
        name: 'Seal kit',
        stock: 3,
        reorderLevel: 1,
        unitCostPaise: 5000,
      });
      const shelf = await get(as.mechanic, '/operations/partsAvailable');
      expect(JSON.stringify(shelf.body)).not.toContain('unitCostPaise');
      const ask = await op(as.mechanic, 'requestPart', {
        record,
        part: part.id,
        quantity: 2,
      }).expect(201);
      const wanted = { request: ask.body.data._id };
      await op(as.mechanic, 'issuePart', wanted).expect(403);
      const issued = await Promise.all(
        [1, 2].map(() => op(as.manager, 'issuePart', wanted)),
      );
      expect(issued.map((r) => r.status).sort()).toEqual([201, 409]);
      expect((await M.SparePart.findById(part.id)).stock).toBe(1);
      expect(
        await M.InventoryTransaction.countDocuments({ maintenance: record }),
      ).toBe(1);
      await op(as.mechanic, 'finishRepair', {
        record,
        work: 'Seal replaced and tested',
        costPaise: 25000,
      }).expect(201);
      expect((await M.MaintenanceRecord.findById(record)).status).toBe(
        'Awaiting approval',
      );
      expect((await M.Equipment.findById(equipment)).status).toBe(
        'Under Maintenance',
      );
      await op(as.mechanic, 'approveRepair', {
        record,
        decision: 'Approve',
      }).expect(403);
      await op(as.manager, 'approveRepair', {
        record,
        decision: 'Return',
        note: 'Road test it',
      }).expect(201);
      await op(as.mechanic, 'finishRepair', {
        record,
        work: 'Road tested',
        costPaise: 25000,
      }).expect(201);
      await op(as.manager, 'approveRepair', {
        record,
        decision: 'Approve',
      }).expect(201);
      expect((await M.Equipment.findById(equipment)).status).toBe('Available');
      const readings = await get(
        as.mechanic,
        '/portal/engine-hours?equipment=' + equipment,
      ).expect(200);
      expect(readings.body.data.readings.map((r) => r.hours)).toEqual(
        expect.arrayContaining([101, 101.5]),
      );
    },
  );
  replica('repair expenses need their own permission', async () => {
    const { agent, user } = await account('Mechanic', 'junior');
    const employee = await M.Employee.create({
      name: 'Junior',
      phone: '9333333333',
      jobTitle: 'Mechanic',
      user: user._id,
    });
    await call(as.owner, 'put', `/users/${user.id}/permissions`, {
      grants: [],
      revokes: ['maintenance:expense'],
    }).expect(200);
    const e = await machine();
    const row = await op(as.manager, 'maintenance', {
      equipment: e.id,
      mechanic: employee.id,
      kind: 'Breakdown',
      description: 'Battery',
    }).expect(201);
    const record = row.body.data._id;
    // One mechanic cannot work on a repair assigned to another.
    await op(as.mechanic, 'finishRepair', { record, work: 'x' }).expect(409);
    await op(agent, 'finishRepair', {
      record,
      work: 'Charged',
      costPaise: 100,
    }).expect(403);
    await op(agent, 'finishRepair', { record, work: 'Charged' }).expect(201);
    expect((await M.MaintenanceRecord.findById(record)).status).toBe(
      'Completed',
    );
  });
});

describe('Tasks, dashboards and alerts', () => {
  replica(
    'staff see their own tasks, and only managers assign them',
    async () => {
      const { user: colleague, agent } = await account('Staff', 'colleague');
      const make = (by, body) =>
        op(by, 'task', { kind: 'Task', title: 'Call back', ...body });
      await make(as.staff, { assignee: colleague.id }).expect(403);
      await make(as.manager, { assignee: people.operator.user.id }).expect(422);
      const task = await make(as.manager, { assignee: colleague.id }).expect(
        201,
      );
      const inquiry = await make(as.staff, {
        kind: 'Farmer inquiry',
        title: 'Asks about sowing',
        farmer: farmer.id,
        channel: 'Phone',
      }).expect(201);
      const mine = await get(as.staff, '/operations/tasks').expect(200);
      const ids = mine.body.data.items.map((t) => t._id);
      expect(ids).toContain(inquiry.body.data._id);
      expect(ids).not.toContain(task.body.data._id);
      const done = { task: task.body.data._id, outcome: 'Called' };
      await op(as.staff, 'completeTask', done).expect(409);
      await op(agent, 'completeTask', done).expect(201);
      const board = await get(as.staff, '/portal/staff').expect(200);
      expect(board.body.data.counts.inquiries).toBeGreaterThan(0);
    },
  );
  test('the manager dashboard counts real records', async () => {
    const before = await get(as.manager, '/portal/manager').expect(200);
    await booking();
    const after = await get(as.manager, '/portal/manager').expect(200);
    expect(after.body.data.counts.pendingRequests).toBe(
      before.body.data.counts.pendingRequests + 1,
    );
    expect(JSON.stringify(after.body)).not.toContain('Paise');
    expect(
      await M.Notification.exists({
        user: people.manager.user._id,
        title: 'New rental request',
      }),
    ).toBeTruthy();
  });
  replica('time-based alerts are delivered once', async () => {
    const { b } = await assigned();
    await raiseAlerts();
    await raiseAlerts();
    const alerts = await M.Notification.find({
      user: people.manager.user._id,
      title: 'Job delayed',
      message: { $regex: b.number },
    });
    expect(alerts).toHaveLength(1);
    const read = await post(as.manager, '/notifications/read-all', {});
    expect(read.body.data.read).toBeGreaterThan(0);
  });
});
