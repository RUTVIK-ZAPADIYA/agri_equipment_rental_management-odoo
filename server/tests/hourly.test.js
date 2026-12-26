import { afterAll, beforeAll, expect, test } from '@jest/globals';
import * as M from '../src/models/index.js';
import { chargeByHour } from '../src/modules/hourly.js';
import {
  buildWorld,
  call,
  closeWorld,
  hour,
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
let sequence = 0;
const booking = (service, extra) =>
  M.Booking.create({
    number: 'OLD-' + ++sequence,
    farmer: w.farmer._id,
    service: service._id,
    startAt: w.at(2, 8),
    endAt: w.at(2, 12),
    agreedRatePaise: service.currentRatePaise,
    rateUnit: service.unit,
    rateVersion: 1,
    ...extra,
  });
test('older services and open bookings move to hourly charging at the agreed price', async () => {
  const combine = await M.RentalService.create({
    name: 'Combine',
    unit: 'Acre',
    currentRatePaise: 200000,
  });
  const drill = await M.RentalService.create({
    name: 'Drill',
    unit: 'Acre',
    currentRatePaise: 90000,
  });
  const tools = await M.RentalService.create({
    name: 'Tools',
    unit: 'Day',
    currentRatePaise: 30000,
  });
  // As stored by the version before this rule.
  await M.RentalService.collection.updateOne(
    { _id: tools._id },
    { $unset: { withOperator: 1 } },
  );
  const done = await booking(combine, { quantity: 8, status: 'Completed' });
  const machine = await w.machine();
  await M.Job.create({
    booking: done._id,
    equipment: machine._id,
    employee: w.people.amar.employee._id,
    status: 'Completed',
    workingHours: 4,
    areaAcres: 8,
  });
  const open = await booking(combine, { quantity: 8, discountPaise: 100 });
  const running = await booking(combine, {
    quantity: 6,
    status: 'In Progress',
  });
  const hire = await booking(tools, { quantity: 1, endAt: w.at(3, 8) });
  await M.Booking.collection.updateMany({}, { $unset: { toolHire: 1 } });
  expect(await chargeByHour()).toBe(5);
  // Two acres an hour were measured, so an hour earns what two acres did.
  expect(await M.RentalService.findById(combine._id)).toMatchObject({
    unit: 'Hour',
    currentRatePaise: 400000,
    rateVersion: 2,
    withOperator: true,
  });
  expect(await M.RentalService.findById(drill._id)).toMatchObject({
    unit: 'Hour',
    currentRatePaise: 90000,
  });
  expect(await M.RentalService.findById(tools._id)).toMatchObject({
    unit: 'Hour',
    currentRatePaise: 1250,
    withOperator: false,
  });
  expect(
    (await M.RentalRate.findOne({ service: combine._id, version: 2 })).reason,
  ).toContain('hourly');
  expect(await M.Booking.findById(open._id)).toMatchObject({
    rateUnit: 'Hour',
    quantity: 4,
    agreedRatePaise: 400000,
    toolHire: false,
  });
  expect(await M.Booking.findById(hire._id)).toMatchObject({
    rateUnit: 'Hour',
    quantity: 24,
    agreedRatePaise: 1250,
    toolHire: true,
  });
  // What was finished or has started stays exactly as it was agreed.
  for (const [row, quantity] of [
    [done, 8],
    [running, 6],
  ])
    expect(await M.Booking.findById(row._id)).toMatchObject({
      rateUnit: 'Acre',
      quantity,
      agreedRatePaise: 200000,
    });
  expect(await chargeByHour()).toBe(0);
  await machine.deleteOne();
});
test('a service can only be priced by the hour', async () => {
  const send = (extra) =>
    post(w.as.owner, '/rental-services', {
      name: 'Service ' + ++sequence,
      categories: [w.category.id],
      currentRatePaise: 5000,
      ...extra,
    });
  await send({ unit: 'Acre' }).expect(422);
  await send({ unit: 'Day' }).expect(422);
  const { body } = await send({}).expect(201);
  expect(body.data.unit).toBe('Hour');
  await call(w.as.owner, 'patch', '/rental-services/' + body.data._id, {
    unit: 'Acre',
    rateReason: 'Try',
  }).expect(422);
});
replica('a tool hire is billed for the hours it was out', async () => {
  const { body } = await post(w.as.owner, '/rental-services', {
    name: 'Sprayer hire',
    categories: [w.category.id],
    currentRatePaise: 2000,
    withOperator: false,
  }).expect(201);
  const tool = await w.machine();
  const b = await w.book(w.at(2, 8), w.at(2, 12), { service: body.data._id });
  expect(b).toMatchObject({ toolHire: true, rateUnit: 'Hour' });
  await M.Booking.updateOne(
    { _id: b._id },
    {
      status: 'Confirmed',
      startAt: new Date(Date.now() - hour),
      endAt: new Date(Date.now() + 5 * hour),
    },
  );
  const out = await op(w.as.staff, 'checkout', {
    booking: b.id,
    equipment: tool.id,
    amountPaise: 50000,
    method: 'Cash',
    condition: 'Good',
  }).expect(201);
  await M.Deposit.updateOne(
    { _id: out.body.data._id },
    { checkedOutAt: new Date(Date.now() - 2.5 * hour) },
  );
  await op(w.as.staff, 'returnTool', {
    deposit: out.body.data._id,
    damagePaise: 0,
    latePaise: 0,
    returnCondition: 'Good',
  }).expect(201);
  expect(await M.Invoice.findOne({ booking: b._id })).toMatchObject({
    quantity: 3,
    unit: 'Hour',
    totalPaise: 6000,
  });
});
