import { beforeAll, afterAll, test, expect } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { app } from '../src/app.js';
import * as M from '../src/models/index.js';
import { env } from '../src/config/env.js';
import { connectDatabase } from '../src/config/db.js';
import { deliveredCode, closeMailbox } from './helpers/mailbox.js';
let owner, farmer, service, category, field;
const send = (agent, path, body) =>
  agent
    .post('/api/v1' + path)
    .set('Origin', env.CLIENT_ORIGIN)
    .send(body);
async function login(role) {
  const email = role.toLowerCase() + '@ops.test',
    password = 'Operations-test-password-2026';
  const user = await M.User.create({
    name: role,
    email,
    role,
    passwordHash: await bcrypt.hash(password, 4),
  });
  const agent = request.agent(app);
  const challenge = await send(agent, '/auth/login', { email, password });
  await send(agent, '/auth/verify-otp', {
    challengeId: challenge.body.data.challengeId,
    otp: deliveredCode(email),
  }).expect(200);
  return { agent, user };
}
beforeAll(async () => {
  await connectDatabase();
  owner = (await login('Owner')).agent;
  const village = await M.Village.create({
    name: 'Sample village',
    district: 'District',
    state: 'State',
  });
  farmer = await M.Farmer.create({
    name: 'Test customer',
    phone: '9999999999',
    village: village._id,
  });
  field = await M.Field.create({
    farmer: farmer._id,
    village: village._id,
    areaAcres: 10,
    identifier: 'North',
  });
  category = await M.EquipmentCategory.create({ name: 'Tractor' });
  service = await M.RentalService.create({
    name: 'Cultivation',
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
async function book(extra = {}) {
  const response = await send(owner, '/bookings', {
    farmer: farmer.id,
    field: field.id,
    service: service.id,
    startAt: new Date(Date.now() + 3600000).toISOString(),
    endAt: new Date(Date.now() + 7200000).toISOString(),
    quantity: 2,
    ...extra,
  }).expect(201);
  return response.body.data;
}
const replica =
  process.env.AGRI_EXPECT_TRANSACTIONS === 'true' ? test : test.skip;
async function confirmed(extra) {
  const b = await book(extra);
  await send(owner, '/bookings/' + b._id + '/transition', {
    action: 'confirm',
  }).expect(200);
  return b;
}
async function fleet() {
  const machine = await M.Equipment.create({
    name: 'Field tractor',
    category: category._id,
    code: new mongoose.Types.ObjectId().toString(),
  });
  const employee = await M.Employee.create({
    name: 'Driver',
    jobTitle: 'Operator',
    phone: '9999999999',
  });
  return { equipment: machine.id, employee: employee.id, travelMinutes: 30 };
}
replica(
  'overlapping dispatch races permit one allocation and release permits reallocation',
  async () => {
    const resource = await fleet(),
      a = await confirmed(),
      b = await confirmed();
    const responses = await Promise.all(
      [a, b].map((row) =>
        send(owner, '/operations/allocate', { ...resource, booking: row._id }),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    const winner = responses.find((r) => r.status === 201).body.data;
    await send(owner, '/bookings/' + winner._id + '/transition', {
      action: 'reschedule',
      reason: 'Rain',
      startAt: new Date(Date.now() + 86400000).toISOString(),
      endAt: new Date(Date.now() + 90000000).toISOString(),
    }).expect(409);
    await send(owner, '/operations/release', {
      booking: winner._id,
      reason: 'Rain',
    }).expect(201);
    await send(owner, '/operations/allocate', {
      ...resource,
      booking: b._id,
    }).expect(201);
  },
);
async function finishJob() {
  const b = await confirmed(),
    resources = await fleet();
  await send(owner, '/operations/allocate', {
    booking: b._id,
    ...resources,
  }).expect(201);
  await M.Booking.updateOne(
    { _id: b._id },
    { $set: { startAt: new Date(Date.now() - 60000) } },
  );
  const job = await M.Job.findOne({ booking: b._id, status: 'Scheduled' });
  await send(owner, '/operations/start', {
    job: job.id,
    startReading: 20,
  }).expect(201);
  await send(owner, '/operations/finish', {
    job: job.id,
    endReading: 19,
    areaAcres: 2,
    fuelLitres: 1,
  }).expect(422);
  await send(owner, '/operations/finish', {
    job: job.id,
    endReading: 22,
    areaAcres: 2,
    fuelLitres: 1,
  }).expect(201);
  const { body } = await send(
    owner,
    '/operations/jobs/' + job.id + '/confirmation-link',
    {},
  ).expect(200);
  const confirm = {
    token: body.data.token,
    name: 'Test farmer',
    accepted: true,
  };
  await send(request(app), '/field-confirmation/preview', {
    token: confirm.token,
  }).expect(200);
  await send(request(app), '/field-confirmation/confirm', confirm).expect(200);
  await send(request(app), '/field-confirmation/confirm', confirm).expect(410);
  return { b, job, resources };
}
replica(
  'fieldwork uses engine readings and requires single-use farmer confirmation',
  async () => {
    const { job } = await finishJob();
    expect((await M.JobMeasurement.findOne({ job: job.id })).quantity).toBe(2);
  },
);
replica(
  'verified work issues one invoice and idempotent partial receipts cannot overcollect',
  async () => {
    const { job } = await finishJob();
    const invoice = await M.Invoice.findOne({ job: job.id });
    expect(invoice.totalPaise).toBe(20000);
    expect(invoice.paidPaise).toBe(0);
    const payment = {
      invoice: invoice.id,
      amountPaise: 12000,
      method: 'Cash',
      idempotencyKey: crypto.randomUUID(),
    };
    const responses = await Promise.all(
      [1, 2].map(() => send(owner, '/operations/payment', payment)),
    );
    expect(responses.map((r) => r.status)).toEqual([201, 201]);
    expect(await M.Payment.countDocuments({ invoice: invoice.id })).toBe(1);
    await send(owner, '/operations/payment', {
      ...payment,
      idempotencyKey: crypto.randomUUID(),
    }).expect(409);
    await send(owner, '/operations/payment', {
      ...payment,
      amountPaise: 8000,
      method: 'UPI',
      reference: 'upitest',
      idempotencyKey: crypto.randomUUID(),
    }).expect(201);
    expect((await M.Invoice.findById(invoice.id)).status).toBe('Paid');
  },
);
replica(
  'tool rental adjusts deposit once and retains rental balance',
  async () => {
    const tools = await M.RentalService.create({
      name: 'Tools',
      unit: 'Hour',
      currentRatePaise: 30000,
      withOperator: false,
    });
    const b = await confirmed({ service: tools.id });
    const resource = await fleet();
    await M.Booking.updateOne(
      { _id: b._id },
      { $set: { startAt: new Date(Date.now() - 10000) } },
    );
    const checkout = await send(owner, '/operations/checkout', {
      booking: b._id,
      equipment: resource.equipment,
      amountPaise: 50000,
      condition: 'Good',
      method: 'Cash',
    }).expect(201);
    const data = {
      deposit: checkout.body.data._id,
      latePaise: 0,
      damagePaise: 2000,
      returnCondition: 'Bent',
    };
    const ret = await send(owner, '/operations/returnTool', data).expect(201);
    expect(ret.body.data.refundedPaise).toBe(48000);
    await send(owner, '/operations/returnTool', data).expect(409);
    const inv = await M.Invoice.findOne({ booking: b._id });
    expect(inv.totalPaise - inv.paidPaise).toBe(30000);
  },
);
replica(
  'fuel validates job association and concurrent consumption cannot overdraw stock',
  async () => {
    const resource = await fleet();
    const fuel = {
      equipment: resource.equipment,
      employee: resource.employee,
      litres: 25,
      costPaise: 225000,
      engineHours: 100,
    };
    await send(owner, '/operations/fuel', {
      ...fuel,
      job: new mongoose.Types.ObjectId().toString(),
    }).expect(409);
    await send(owner, '/operations/fuel', fuel).expect(201);
    const part = await send(owner, '/operations/part', {
      name: 'Filter',
      sku: 'F1',
      reorderLevel: 2,
      unitCostPaise: 100,
    }).expect(201);
    const data = { part: part.body.data._id, quantity: 2 };
    await send(owner, '/operations/stock', {
      ...data,
      type: 'Purchase',
      unitCostPaise: 110,
    }).expect(201);
    const result = await Promise.all(
      [1, 2].map(() =>
        send(owner, '/operations/stock', {
          ...data,
          type: 'Consumption',
          equipment: resource.equipment,
        }),
      ),
    );
    expect(result.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await M.SparePart.findById(data.part)).stock).toBe(0);
  },
);
replica(
  'engine hour service due blocks dispatch during repair and restores availability',
  async () => {
    const resource = await fleet();
    const mechanic = await M.Employee.create({
      name: 'Repair tech',
      jobTitle: 'Mechanic',
      phone: '9999999999',
    });
    const plan = await send(owner, '/operations/maintenance', {
      equipment: resource.equipment,
      mechanic: mechanic.id,
      kind: 'Preventive',
      description: 'Service',
      dueHours: 0,
    }).expect(201);
    const record = plan.body.data._id;
    const due = await owner.get('/api/v1/operations/serviceDue').expect(200);
    expect(due.body.data.items[0]._id).toBe(record);
    await send(owner, '/operations/beginRepair', { record }).expect(201);
    await send(owner, '/operations/allocate', {
      ...resource,
      booking: (await confirmed())._id,
    }).expect(409);
    await send(owner, '/operations/finishRepair', {
      record,
      costPaise: 50000,
      work: 'Service complete',
    }).expect(201);
    expect((await M.Equipment.findById(resource.equipment)).status).toBe(
      'Available',
    );
  },
);
replica(
  'wages use attendance minutes, pay once, deny operator access and keep subsidy separate',
  async () => {
    const employee = (await fleet()).employee;
    const operator = (await login('Operator')).agent;
    await send(operator, '/operations/wageRate', {
      employee,
      hourlyRatePaise: 10000,
    }).expect(403);
    await send(owner, '/operations/wageRate', {
      employee,
      hourlyRatePaise: 10000,
    }).expect(201);
    const input = { employee, day: '2025-04-01', minutes: 90 };
    const record = await send(owner, '/operations/attendance', input).expect(
      201,
    );
    expect(record.body.data.wagesPaise).toBe(15000);
    await send(owner, '/operations/attendance', input).expect(409);
    const wage = { attendance: record.body.data._id, method: 'Cash' };
    await send(owner, '/operations/salary', wage).expect(201);
    await send(owner, '/operations/salary', wage).expect(409);
    await send(owner, '/operations/expense', {
      category: 'Subsidy',
      amountPaise: 10000,
      description: 'Grant',
      method: 'Bank Transfer',
      idempotencyKey: crypto.randomUUID(),
    }).expect(201);
    const totals = await owner.get('/api/v1/operations/summary').expect(200);
    expect(totals.body.data.subsidyPaise).toBe(10000);
    expect(totals.body.data.otherExpensesPaise).toBe(15000);
  },
);
replica(
  'reports aggregate settlement periods and equipment costs',
  async () => {
    for (const report of [
      'revenue',
      'bookings',
      'farmers',
      'machines',
      'operators',
    ]) {
      const result = await owner
        .get('/api/v1/operations/reports')
        .query({ report, from: '2020-01-01', to: '2099-01-01', period: 'week' })
        .expect(200);
      expect(result.body.data.length).toBeGreaterThan(0);
      if (report === 'machines')
        expect(result.body.data.some((m) => m.partsPaise === 220)).toBe(true);
    }
  },
);
replica(
  'reminders require an email, send to the farmer once and throttle repeats',
  async () => {
    const { job } = await finishJob();
    const bill = await M.Invoice.findOne({ job: job.id });
    const url = '/operations/emailReminder';
    await send(owner, url, { invoice: bill.id }).expect(422);
    await M.Farmer.updateOne(
      { _id: farmer._id },
      { $set: { email: 'customer@agri.test' } },
    );
    await send(owner, url, { invoice: bill.id }).expect(200);
    await send(owner, url, { invoice: bill.id }).expect(409);
  },
);
replica(
  'travel buffer blocks an adjacent reservation for the same operator',
  async () => {
    const first = await confirmed(),
      resources = await fleet(),
      next = await confirmed({
        startAt: first.endAt,
        endAt: new Date(Date.parse(first.endAt) + 3600000).toISOString(),
      });
    await send(owner, '/operations/allocate', {
      ...resources,
      booking: first._id,
    }).expect(201);
    const params = { booking: next._id, travelMinutes: 10, kind: 'operator' };
    const available = await owner
      .get('/api/v1/operations/available')
      .query(params)
      .expect(200);
    expect(available.body.data.some((r) => r._id === resources.employee)).toBe(
      false,
    );
    // Changing a reserved booking may keep its own operator and machine.
    const own = async (kind) =>
      (
        await owner
          .get('/api/v1/operations/available')
          .query({ booking: first._id, travelMinutes: 0, kind })
          .expect(200)
      ).body.data.map((r) => r._id);
    expect(await own('operator')).toContain(resources.employee);
    expect(await own('equipment')).toContain(resources.equipment);
    await send(owner, `/bookings/${first._id}/transition`, {
      action: 'confirm',
    })
      .expect(409)
      .then((r) => expect(r.body.error.message).toMatch(/already confirmed/));
    const other = await fleet();
    const allocation = {
      equipment: other.equipment,
      employee: resources.employee,
      booking: next._id,
    };
    await send(owner, '/operations/allocate', {
      ...allocation,
      travelMinutes: 10,
    }).expect(409);
    await send(owner, '/operations/allocate', {
      ...allocation,
      travelMinutes: 0,
    }).expect(201);
  },
);
replica(
  'linked operators see only their work, and work agreed per acre earlier still bills by area',
  async () => {
    const email = 'assigned@ops.test',
      password = 'Operations-test-password-2026';
    const user = await M.User.create({
      name: 'Assigned',
      email,
      role: 'Operator',
      passwordHash: await bcrypt.hash(password, 4),
    });
    const agent = request.agent(app);
    const challenge = await send(agent, '/auth/login', { email, password });
    await send(agent, '/auth/verify-otp', {
      challengeId: challenge.body.data.challengeId,
      otp: deliveredCode(email),
    }).expect(200);
    const acre = await M.RentalService.create({
      name: 'Acre hire',
      unit: 'Hour',
      currentRatePaise: 100,
    });
    const b = await confirmed({ service: acre.id, discountPaise: 1 }),
      resources = await fleet();
    // Agreed before hourly charging, and already under way when it changed.
    await M.Booking.updateOne({ _id: b._id }, { rateUnit: 'Acre' });
    await M.Employee.updateOne(
      { _id: resources.employee },
      { $set: { user: user._id } },
    );
    await send(owner, '/operations/allocate', {
      ...resources,
      booking: b._id,
    }).expect(201);
    const jobs = await agent.get('/api/v1/operations/jobs').expect(200);
    expect(jobs.body.data.pagination.total).toBe(1);
    const job = jobs.body.data.items[0]._id;
    await M.Booking.updateOne(
      { _id: b._id },
      { $set: { startAt: new Date(Date.now() - 1000) } },
    );
    await send(agent, '/operations/start', { job, startReading: 1 }).expect(
      201,
    );
    await send(agent, '/operations/finish', {
      job,
      endReading: 4,
      areaAcres: 1.005,
      fuelLitres: 3,
    }).expect(201);
    expect(await M.Invoice.exists({ job })).toBeNull();
    const link = await send(
      agent,
      '/operations/jobs/' + job + '/confirmation-link',
      {},
    ).expect(200);
    await send(request(app), '/field-confirmation/confirm', {
      token: link.body.data.token,
      name: 'Test farmer',
      accepted: true,
    }).expect(200);
    const bill = await M.Invoice.findOne({ job });
    expect(bill.subtotalPaise).toBe(101);
    expect(bill.totalPaise).toBe(100);
    await agent.get('/api/v1/operations/invoices').expect(403);
  },
);
test('booking calendar, confirmation, rain reschedule, history and cancellation', async () => {
  const b = await book({ source: 'WhatsApp', season: 'Rabi', priority: 1 });
  const path = '/bookings/' + b._id + '/transition';
  await send(owner, path, { action: 'confirm' }).expect(200);
  await send(owner, path, { action: 'confirm' }).expect(409);
  const move = await send(owner, path, {
    action: 'reschedule',
    reason: 'Rain',
    startAt: new Date(Date.now() + 86400000).toISOString(),
    endAt: new Date(Date.now() + 90000000).toISOString(),
  }).expect(200);
  expect(move.body.data.history[1].previousStart).toBe(b.startAt);
  const list = await owner
    .get('/api/v1/bookings?season=Rabi&status=Confirmed')
    .expect(200);
  expect(list.body.data.items).toHaveLength(1);
  await send(owner, path, {
    action: 'cancel',
    reason: 'Farmer requested',
  }).expect(200);
  await send(owner, path, { action: 'confirm' }).expect(409);
});
