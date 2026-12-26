import { afterAll, beforeAll, beforeEach, expect, test } from '@jest/globals';
import * as M from '../src/models/index.js';
import {
  AutomationRun,
  AutomationSettings,
  Delivery,
  Disruption,
} from '../src/modules/automation/models.js';
import { processQueue } from '../src/modules/automation/allocationEngine.js';
import { reserve } from '../src/modules/operations/reservations.js';
import { transaction } from '../src/modules/operations/shared.js';
import { travel } from '../src/modules/automation/availabilityCalendar.js';
import { defaults } from '../src/modules/automation/settings.js';
import { buildWorld, closeWorld, hour, op, post } from './helpers/world.js';
const replica =
  process.env.AGRI_EXPECT_TRANSACTIONS === 'true' ? test : test.skip;
let w;
beforeAll(async () => {
  w = await buildWorld();
});
afterAll(closeWorld);
/** Every test starts with an empty calendar and its own fleet. */
beforeEach(async () => {
  for (const model of [
    M.MachineAssignment,
    M.OperatorAssignment,
    M.Job,
    M.Booking,
    M.MaintenanceRecord,
    M.Equipment,
    Disruption,
    AutomationSettings,
    Delivery,
  ])
    await model.deleteMany({});
  await M.Employee.updateMany({}, { $set: { active: true } });
});
const reload = (b) => M.Booking.findById(b._id);
const live = (model, booking) =>
  model.countDocuments({ booking: booking._id, status: 'Assigned' });

replica(
  'scenario 1: a request is confirmed without anyone acting',
  async () => {
    const used = await w.machine({ engineHours: 900 });
    const fresh = await w.machine({ engineHours: 10 });
    const b = await w.book(w.at(1, 10), w.at(1, 12));
    expect(b).toMatchObject({
      status: 'Pending',
      estimatePaise: 20000,
      estimatedHours: 2,
    });
    expect(b.queue.state).toBe('Queued');
    expect(await processQueue()).toMatchObject({ allocated: 1 });
    const after = await reload(b);
    expect(after).toMatchObject({ status: 'Confirmed', allocated: true });
    expect(after.queue.state).toBe('Allocated');
    const slot = await M.MachineAssignment.findOne({ booking: b._id });
    expect(slot.equipment).toEqual(fresh._id);
    // 5 km at 25 km/h is 12 minutes, plus the 15-minute buffer.
    expect(slot.travelMinutes).toBe(27);
    const duty = await M.OperatorAssignment.findOne({ booking: b._id });
    expect(duty).toMatchObject({ duty: 'Assigned', automated: true });
    expect(await M.Job.findById(duty.job)).toMatchObject({ automated: true });
    const run = await AutomationRun.findOne({ 'entity.id': b._id });
    expect(run).toMatchObject({
      status: 'Succeeded',
      decision: 'Confirmed and reserved',
    });
    expect(run.reason).toContain('fewest engine hours');
    expect(run.considered.machines[0].options.map((o) => String(o.id))).toEqual(
      [fresh.id, used.id],
    );
    const events = await Delivery.distinct('event', { 'entity.id': b._id });
    expect(events).toEqual(
      expect.arrayContaining([
        'request.received',
        'booking.confirmed',
        'duty.assigned',
        'manager.confirmed',
      ]),
    );
    const told = await Delivery.findOne({ event: 'duty.assigned' });
    const facts = Object.fromEntries(told.payload.facts);
    expect(facts).toMatchObject({ Village: 'Gondal', Contact: '9888888888' });
    expect(JSON.stringify(told)).not.toContain('₹');
    // Running again changes nothing.
    expect(await processQueue()).toMatchObject({ allocated: 0 });
    expect(await live(M.MachineAssignment, b)).toBe(1);
  },
);
replica(
  'scenario 2: two requests, one machine: the first one wins',
  async () => {
    await w.machine();
    const window = [w.at(1, 10), w.at(1, 12)];
    const [a, b] = await Promise.all([w.book(...window), w.book(...window)]);
    const [first, second] = [a, b].sort(
      (x, y) =>
        x.requestedAt - y.requestedAt || String(x._id).localeCompare(y._id),
    );
    // Two servers run the pass at the same moment.
    await Promise.all([processQueue(), processQueue()]);
    await processQueue();
    expect((await reload(first)).status).toBe('Confirmed');
    const later = await reload(second);
    expect(later).toMatchObject({ status: 'Pending', allocated: false });
    expect(later.queue).toMatchObject({ state: 'Waiting', code: 'NO_MACHINE' });
    // The machine is free again after the first job and the travel buffer.
    expect(+later.queue.suggestedStart).toBeGreaterThanOrEqual(+w.at(1, 12));
    expect(+later.queue.suggestedStart).toBeLessThanOrEqual(+w.at(1, 13));
  },
);
replica('twelve competing reservations leave exactly one holder', async () => {
  const machine = await w.machine();
  const bookings = [];
  for (let i = 0; i < 12; i += 1)
    bookings.push(await w.book(w.at(2, 10), w.at(2, 12)));
  await M.Booking.updateMany({}, { $set: { status: 'Confirmed' } });
  const results = await Promise.allSettled(
    bookings.map((b, i) =>
      transaction(async (s) =>
        reserve(
          await M.Booking.findById(b._id).session(s),
          {
            machines: [machine._id],
            employee: w.people[i % 2 ? 'amar' : 'bina'].employee._id,
            travelMinutes: 10,
          },
          s,
        ),
      ),
    ),
  );
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect(await M.MachineAssignment.countDocuments()).toBe(1);
  expect(await M.OperatorAssignment.countDocuments()).toBe(1);
  expect(await M.Job.countDocuments()).toBe(1);
  expect(await M.Booking.countDocuments({ allocated: true })).toBe(1);
});
replica('scenarios 3 and 4: no machine, then no operator', async () => {
  const b = await w.book(w.at(1, 10), w.at(1, 12));
  await processQueue();
  expect((await reload(b)).queue).toMatchObject({
    state: 'Waiting',
    code: 'NO_MACHINE',
  });
  await w.machine();
  await M.Employee.updateMany({}, { $set: { active: false } });
  await processQueue();
  let row = await reload(b);
  expect(row.status).toBe('Pending');
  expect(row.queue.code).toBe('NO_OPERATOR');
  expect(await M.MachineAssignment.countDocuments()).toBe(0);
  await M.Employee.updateMany({}, { $set: { active: true } });
  await processQueue();
  row = await reload(b);
  expect(row.status).toBe('Confirmed');
  const history = await AutomationRun.find({ 'entity.id': b._id }).sort({
    createdAt: 1,
  });
  expect(history.map((r) => r.after.code || r.after.state)).toEqual([
    'NO_MACHINE',
    'NO_OPERATOR',
    'Allocated',
  ]);
  // The farmer hears about the wait once, however long it lasts.
  expect(await Delivery.countDocuments({ event: 'request.waiting' })).toBe(1);
});
replica('scenario 5: overlap and travel time both count', async () => {
  await w.machine();
  await w.book(w.at(1, 10), w.at(1, 12));
  await processQueue();
  const tight = await w.book(w.at(1, 12), w.at(1, 14));
  await processQueue();
  expect((await reload(tight)).queue.code).toBe('NO_MACHINE');
  const reasons = (
    await AutomationRun.findOne({ 'entity.id': tight._id })
  ).considered.machines[0].options.map((o) => o.reason);
  expect(reasons).toEqual(['No time to travel between jobs']);
  const roomy = await w.book(w.at(1, 15), w.at(1, 17));
  await processQueue();
  expect((await reload(roomy)).status).toBe('Confirmed');
});
replica(
  'an older waiting request is not overtaken for its resources',
  async () => {
    const machine = await w.machine();
    const blocker = await w.book(w.at(1, 10), w.at(1, 12));
    await processQueue();
    const older = await w.book(w.at(1, 11), w.at(1, 15));
    const younger = await w.book(w.at(1, 14), w.at(1, 16));
    const other = await M.EquipmentCategory.create({ name: 'Harvester' });
    const harvest = await M.RentalService.create({
      name: 'Harvesting',
      unit: 'Hour',
      currentRatePaise: 50000,
      categories: [other._id],
    });
    await w.machine({ category: other._id });
    const unrelated = await w.book(w.at(1, 14), w.at(1, 16), {
      service: harvest.id,
    });
    await processQueue();
    expect((await reload(older)).queue.code).toBe('NO_MACHINE');
    expect((await reload(younger)).queue).toMatchObject({
      state: 'Waiting',
      code: 'OLDER_FIRST',
    });
    expect((await reload(unrelated)).status).toBe('Confirmed');
    // The first job is released: the older request gets the machine.
    await op(w.as.manager, 'release', {
      booking: blocker.id,
      reason: 'Farmer not ready',
    }).expect(201);
    expect((await reload(blocker)).queue.state).toBe('Manual');
    await processQueue();
    expect((await reload(older)).status).toBe('Confirmed');
    expect((await reload(younger)).queue.code).toBe('NO_MACHINE');
    expect(
      await M.MachineAssignment.countDocuments({
        equipment: machine._id,
        status: 'Assigned',
      }),
    ).toBe(1);
  },
);
replica(
  'priority and arrival time cannot be set by the requester',
  async () => {
    const body = {
      farmer: w.farmer.id,
      service: w.service.id,
      startAt: w.at(1, 10).toISOString(),
      endAt: w.at(1, 12).toISOString(),
      quantity: 2,
    };
    for (const extra of [
      { requestedAt: '2020-01-01T00:00:00.000Z' },
      { queue: { expeditedAt: '2020-01-01T00:00:00.000Z' } },
    ])
      await post(w.as.staff, '/bookings', { ...body, ...extra }).expect(422);
  },
);
replica('missing details go to a person with the reason', async () => {
  await w.machine();
  const second = await M.Field.create({
    farmer: w.farmer._id,
    village: w.village._id,
    areaAcres: 2,
    identifier: 'South',
  });
  const noField = await w.book(w.at(1, 10), w.at(1, 12), { field: undefined });
  const tooShort = await w.book(w.at(1, 10), w.at(1, 12), { quantity: 5 });
  const pair = await M.RentalService.create({
    name: 'Tractor and plough',
    unit: 'Hour',
    currentRatePaise: 1,
    categories: [
      w.category._id,
      (await M.EquipmentCategory.create({ name: 'Plough' }))._id,
    ],
  });
  const unclear = await w.book(w.at(1, 10), w.at(1, 12), { service: pair.id });
  await processQueue();
  const codes = [];
  for (const b of [noField, tooShort, unclear])
    codes.push((await reload(b)).queue);
  expect(codes.map((q) => [q.state, q.code])).toEqual([
    ['Attention', 'FIELD'],
    ['Attention', 'DURATION'],
    ['Attention', 'SERVICE_SETUP'],
  ]);
  await second.deleteOne();
  pair.implementCategories = [pair.categories[1]];
  await pair.save();
  const plough = await w.machine({ category: pair.categories[1] });
  const both = await w.book(w.at(1, 10), w.at(1, 12), { service: pair.id });
  await processQueue();
  const taken = await M.MachineAssignment.find({ booking: both._id });
  expect(taken).toHaveLength(2);
  expect(taken.map((t) => String(t.equipment))).toContain(plough.id);
});
replica('broken, due or absent resources are never chosen', async () => {
  const down = await w.machine({ engineHours: 1 });
  const due = await w.machine({ engineHours: 2 });
  const good = await w.machine({ engineHours: 500 });
  await M.MaintenanceRecord.create([
    {
      equipment: down._id,
      description: 'Smoke',
      status: 'Reported',
      machineDown: true,
    },
    { equipment: due._id, description: 'Oil', dueHours: 1 },
  ]);
  await Disruption.create({
    kind: 'Absence',
    employee: w.people.amar.employee._id,
    startAt: w.at(1, 0),
    endAt: w.at(2, 0),
    reason: 'Leave',
    recordedBy: w.people.manager.user._id,
  });
  const b = await w.book(w.at(1, 10), w.at(1, 12));
  await processQueue();
  expect(await M.MachineAssignment.findOne({ booking: b._id })).toMatchObject({
    equipment: good._id,
  });
  expect(await M.OperatorAssignment.findOne({ booking: b._id })).toMatchObject({
    employee: w.people.bina.employee._id,
  });
});
replica('a failure in the middle leaves nothing behind', async () => {
  const machine = await w.machine();
  const b = await w.book(w.at(1, 10), w.at(1, 12));
  await expect(
    transaction(async (s) => {
      const row = await M.Booking.findById(b._id).session(s);
      row.status = 'Confirmed';
      await reserve(
        row,
        {
          machines: [machine._id],
          employee: w.people.amar.employee._id,
          travelMinutes: 0,
          automated: true,
        },
        s,
      );
      throw new Error('power cut');
    }),
  ).rejects.toThrow('power cut');
  expect((await reload(b)).status).toBe('Pending');
  for (const model of [M.MachineAssignment, M.OperatorAssignment, M.Job])
    expect(await model.countDocuments()).toBe(0);
});
replica(
  'switched off, everything stays with people and nothing is lost',
  async () => {
    await w.machine();
    const b = await w.book(w.at(1, 10), w.at(1, 12));
    await AutomationSettings.create({ values: { enabled: false } });
    expect(await processQueue()).toEqual({ skipped: true });
    await post(w.as.manager, `/bookings/${b.id}/transition`, {
      action: 'confirm',
    }).expect(200);
    await AutomationSettings.deleteMany({});
    await processQueue();
    const row = await reload(b);
    expect(row).toMatchObject({ status: 'Confirmed', allocated: false });
    expect(row.queue.state).toBe('Manual');
    expect(await live(M.MachineAssignment, b)).toBe(0);
  },
);
test('travel uses coordinates, then distance, then the default', () => {
  const rules = {
    ...defaults.allocation,
    bufferMinutes: 0,
    baseLatitude: 22,
    baseLongitude: 70,
  };
  const near = { _id: 'a', latitude: 22, longitude: 70.1 };
  expect(travel(null, near, rules)).toBeGreaterThan(25);
  expect(travel(null, near, rules)).toBeLessThan(40);
  expect(travel(null, { _id: 'b', distanceKm: 50 }, rules)).toBe(120);
  expect(travel(null, { _id: 'c', distanceKm: 0 }, rules)).toBe(30);
  expect(travel(near, near, rules)).toBe(10);
  expect(hour).toBe(3600000);
});
