import { afterAll, beforeAll, expect, test } from '@jest/globals';
import * as M from '../src/models/index.js';
import { processQueue } from '../src/modules/automation/allocationEngine.js';
import { repairRecords } from '../src/modules/upkeep.js';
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
let w;
beforeAll(async () => {
  w = await buildWorld();
});
afterAll(closeWorld);
const reload = (b) => M.Booking.findById(b._id);
const change = (agent, b, body) =>
  post(agent, `/bookings/${b._id}/transition`, body);

replica(
  'an allocated booking is cancelled in one step and frees everything',
  async () => {
    const machine = await w.machine();
    const b = await w.book(w.at(2, 10), w.at(2, 12));
    await processQueue();
    expect((await reload(b)).allocated).toBe(true);
    const job = await M.Job.findOne({ booking: b._id });
    await change(w.as.manager, b, {
      action: 'cancel',
      reason: 'Farmer called',
    }).expect(200);
    expect(await reload(b)).toMatchObject({
      status: 'Cancelled',
      allocated: false,
    });
    expect((await M.Job.findById(job._id)).status).toBe('Cancelled');
    for (const model of [M.MachineAssignment, M.OperatorAssignment])
      expect(
        await model.countDocuments({ booking: b._id, status: 'Assigned' }),
      ).toBe(0);
    expect(
      await M.Notification.countDocuments({ event: 'duty.cancelled' }),
    ).toBe(1);
    // The same hours can be given to someone else straight away.
    const next = await w.book(w.at(2, 10), w.at(2, 12));
    await processQueue();
    expect((await reload(next)).allocated).toBe(true);
    // Work that has started is not cancelled from the office.
    await M.Booking.updateOne({ _id: next._id }, { status: 'In Progress' });
    await change(w.as.manager, next, {
      action: 'cancel',
      reason: 'Too late',
    }).expect(409);
    await machine.deleteOne();
  },
);
replica('bookings from before automation can still be moved', async () => {
  const b = await w.book(w.at(4, 10), w.at(4, 12));
  await M.Booking.collection.updateOne(
    { _id: b._id },
    { $unset: { requestedAt: 1, queue: 1 } },
  );
  await change(w.as.manager, b, {
    action: 'reschedule',
    reason: 'Rain',
    startAt: w.at(5, 10).toISOString(),
    endAt: w.at(5, 12).toISOString(),
  }).expect(200);
  expect((await reload(b)).startAt).toEqual(w.at(5, 10));
});
replica('older records are completed once and then left alone', async () => {
  const b = await w.book(w.at(6, 10), w.at(6, 12));
  await M.Booking.collection.updateOne(
    { _id: b._id },
    { $unset: { requestedAt: 1 } },
  );
  await M.User.collection.updateOne(
    { _id: w.people.owner.user._id },
    { $set: { registrationStatus: true } },
  );
  const plough = await M.EquipmentCategory.create({ name: 'Rotavator' });
  const pair = await M.RentalService.create({
    name: 'Tractor and rotavator',
    unit: 'Hour',
    currentRatePaise: 1,
    categories: [w.category._id, plough._id],
  });
  const user = await M.User.create({
    name: 'Unlinked operator',
    email: 'unlinked@automation.test',
    passwordHash: 'x',
    role: 'Operator',
  });
  expect(await repairRecords()).toMatchObject({
    requestTimes: 2,
    accounts: 1,
    services: 1,
    employees: 1,
  });
  const fixed = await reload(b);
  expect(fixed.requestedAt).toEqual(fixed.createdAt);
  expect(
    (await M.RentalService.findById(pair._id)).implementCategories,
  ).toEqual([plough._id]);
  expect(await M.Employee.findOne({ user: user._id })).toMatchObject({
    jobTitle: 'Operator',
    active: true,
  });
  expect(await repairRecords()).toEqual({
    requestTimes: 0,
    accounts: 0,
    services: 0,
    hourlyCharging: 0,
    employees: 0,
  });
});
replica('an operator account always gets an employee record', async () => {
  const known = await M.Employee.create({
    name: 'Known operator',
    phone: '9777777777',
    jobTitle: 'Operator',
  });
  const details = {
    name: 'Known operator',
    email: 'known@automation.test',
    phone: '9777777777',
    password: 'Automation-test-2026',
    role: 'Operator',
  };
  const { body } = await post(w.as.owner, '/users', details).expect(201);
  expect(String((await M.Employee.findById(known._id)).user)).toBe(
    body.data._id,
  );
  // Moving to the office keeps the history but ends field duties.
  await call(w.as.owner, 'patch', `/users/${body.data._id}`, {
    role: 'Staff',
  }).expect(200);
  expect((await M.Employee.findById(known._id)).user).toBeUndefined();
});
replica('nobody can be given work they would never see', async () => {
  const { operator, mechanic } = Object.fromEntries(
    await Promise.all(
      ['Operator', 'Mechanic'].map(async (role) => {
        const email = `left.${role.toLowerCase()}@automation.test`;
        const { body } = await post(w.as.owner, '/users', {
          name: 'Left ' + role,
          email,
          phone: role === 'Operator' ? '9666666661' : '9666666662',
          password: 'Automation-test-2026',
          role,
        }).expect(201);
        const employee = await M.Employee.findOne({ user: body.data._id });
        return [role.toLowerCase(), { user: body.data._id, employee }];
      }),
    ),
  );
  const machine = await w.machine();
  const b = await w.book(w.at(8, 10), w.at(8, 12));
  await change(w.as.manager, b, { action: 'confirm' }).expect(200);
  const free = async () =>
    (
      await get(
        w.as.manager,
        `/operations/available?booking=${b._id}&travelMinutes=0&kind=operator`,
      ).expect(200)
    ).body.data.map((p) => p._id);
  const allocate = () =>
    op(w.as.manager, 'allocate', {
      booking: b.id,
      equipment: machine.id,
      employee: operator.employee.id,
      travelMinutes: 0,
    });
  const repair = () =>
    op(w.as.manager, 'maintenance', {
      equipment: machine.id,
      mechanic: mechanic.employee.id,
      description: 'Oil change',
      kind: 'Preventive',
      dueAt: w.at(9, 10).toISOString(),
    });
  expect(await free()).toContain(operator.employee.id);
  // One account is switched off, the other one removed.
  await call(w.as.owner, 'patch', '/users/' + operator.user, {
    active: false,
  }).expect(200);
  await call(w.as.owner, 'delete', '/users/' + mechanic.user).expect(200);
  expect(await free()).not.toContain(operator.employee.id);
  await allocate().expect(409);
  await repair().expect(409);
  await call(w.as.owner, 'patch', '/users/' + operator.user, {
    active: true,
  }).expect(200);
  await allocate().expect(201);
});
replica(
  'a service with a tractor asks for its implements by itself',
  async () => {
    const drill = await M.EquipmentCategory.create({ name: 'Seed Drill' });
    const { body } = await post(w.as.owner, '/rental-services', {
      name: 'Drilling',
      unit: 'Hour',
      currentRatePaise: 5000,
      categories: [w.category.id, drill.id],
    }).expect(201);
    expect(body.data.implementCategories).toEqual([drill.id]);
    const { body: changed } = await call(
      w.as.owner,
      'patch',
      `/rental-services/${body.data._id}`,
      { categories: [w.category.id] },
    ).expect(200);
    expect(changed.data.implementCategories).toEqual([]);
  },
);
test('one request counts the work each person may do', async () => {
  const count = async (agent) =>
    (await get(agent, '/attention').expect(200)).body.data;
  const owner = await count(w.as.owner);
  expect(owner.requests).toBe(
    await M.Booking.countDocuments({ status: 'Pending' }),
  );
  expect(Object.keys(owner)).toHaveLength(10);
  expect(Object.keys(await count(w.as.amar))).not.toContain('requests');
  expect(await count(w.as.staff)).not.toHaveProperty('approvals');
});
