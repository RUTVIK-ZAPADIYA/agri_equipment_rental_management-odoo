import { afterAll, beforeAll, beforeEach, expect, test } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import * as M from '../src/models/index.js';
import {
  AutomationEvent,
  AutomationRun,
  AutomationSettings,
  Delivery,
  Disruption,
  RescheduleProposal,
} from '../src/modules/automation/models.js';
import { processQueue } from '../src/modules/automation/allocationEngine.js';
import { protectSchedule } from '../src/modules/automation/schedulingEngine.js';
import { sendReminders } from '../src/modules/automation/reminderEngine.js';
import {
  periods,
  sendReports,
} from '../src/modules/automation/reportEngine.js';
import {
  runDeliveries,
  runEvents,
} from '../src/modules/automation/automationEngine.js';
import { getSettings } from '../src/modules/automation/settings.js';
import '../src/modules/automation/workflowManager.js';
import { mailbox } from './helpers/mailbox.js';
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
beforeAll(async () => {
  w = await buildWorld();
});
afterAll(closeWorld);
beforeEach(async () => {
  for (const model of [
    M.MachineAssignment,
    M.OperatorAssignment,
    M.Job,
    M.JobMeasurement,
    M.Invoice,
    M.Payment,
    M.Booking,
    M.MaintenanceRecord,
    M.Equipment,
    M.Notification,
    Disruption,
    RescheduleProposal,
    AutomationEvent,
    AutomationSettings,
    Delivery,
  ])
    await model.deleteMany({});
});
const reload = (b) => M.Booking.findById(b._id);
const slotOf = (b) =>
  M.MachineAssignment.findOne({ booking: b._id, status: 'Assigned' });
const dutyOf = (b) =>
  M.OperatorAssignment.findOne({ booking: b._id, status: 'Assigned' });
const nameOf = async (duty) => (await M.Employee.findById(duty.employee)).name;
const change = (values) =>
  AutomationSettings.findOneAndUpdate(
    { key: 'automation' },
    { $set: { values } },
    { upsert: true },
  );
async function allocated(days = 1, from = 10) {
  const b = await w.book(w.at(days, from), w.at(days, from + 2));
  await processQueue();
  const row = await reload(b);
  expect(row.queue.state).toBe('Allocated');
  return row;
}
/** Moves the booked window so that work can start now. */
async function openWindow(b) {
  await M.Booking.updateOne(
    { _id: b._id },
    {
      $set: {
        startAt: new Date(Date.now() - hour),
        endAt: new Date(Date.now() + 3 * hour),
      },
    },
  );
}
async function worked(quantity = 2) {
  const b = await allocated();
  await openWindow(b);
  const duty = await dutyOf(b);
  const agent = w.as[await nameOf(duty)];
  const job = String(duty.job);
  const { engineHours } = await M.Equipment.findById(
    (await slotOf(b)).equipment,
  );
  await op(agent, 'start', { job, startReading: engineHours }).expect(201);
  await op(agent, 'finish', {
    job,
    endReading: engineHours + quantity,
    areaAcres: 1,
  }).expect(201);
  return { b, job, agent, duty };
}
/** The farmer opens the link from the email that was really delivered. */
async function farmerConfirms() {
  mailbox.messages.length = 0;
  await runDeliveries();
  const mail = mailbox.messages.find((m) =>
    m.raw.includes('Please confirm the field work'),
  );
  const text = mail.raw.replace(/=\r\n/g, '').replace(/=3D/g, '=');
  const token = text.match(/field-confirmation#([\w-]{43})/)[1];
  return post(w.as.staff, '/field-confirmation/confirm', {
    token,
    name: 'Field customer',
    accepted: true,
  });
}

replica(
  'scenario 7: the duty reaches the operator, who answers it',
  async () => {
    await w.machine();
    const b = await allocated();
    const duty = await dutyOf(b);
    const name = await nameOf(duty);
    const other = name === 'amar' ? 'bina' : 'amar';
    const { body } = await get(w.as[name], '/portal/operator').expect(200);
    expect(body.data.jobs[0]).toMatchObject({
      number: b.number,
      duty: { number: duty.number, state: 'Assigned' },
      village: { name: 'Gondal' },
    });
    expect(JSON.stringify(body)).not.toMatch(/Paise|rate"/);
    expect(
      await M.Notification.countDocuments({
        user: w.people[name].user._id,
        event: 'duty.assigned',
      }),
    ).toBe(1);
    const job = String(duty.job);
    await op(w.as[other], 'acknowledge', { job }).expect(404);
    const key = { 'X-Operation-Id': randomUUID() };
    await op(w.as[name], 'acknowledge', { job }, key).expect(201);
    await op(w.as[name], 'acknowledge', { job }, key).expect(200);
    expect((await dutyOf(b)).duty).toBe('Acknowledged');
    await op(w.as[name], 'enRoute', { job }).expect(201);
    // A late, offline acknowledgement does not turn the clock back.
    await op(w.as[name], 'acknowledge', { job }).expect(201);
    expect((await dutyOf(b)).duty).toBe('En Route');
    for (const path of ['reassign', 'absence', 'moveBooking', 'decideProposal'])
      await op(w.as[name], path, {}).expect(403);
  },
);
replica('scenario 6: a dead mail server never undoes a booking', async () => {
  await w.machine();
  const b = await allocated();
  mailbox.rejectMessages = true;
  mailbox.messages.length = 0;
  await runDeliveries();
  mailbox.rejectMessages = false;
  expect((await reload(b)).status).toBe('Confirmed');
  const failed = await Delivery.find({ status: 'Failed' });
  expect(failed.length).toBeGreaterThan(2);
  await post(w.as.staff, `/automation/deliveries/${failed[0].id}/retry`).expect(
    403,
  );
  for (const row of failed)
    await post(w.as.manager, `/automation/deliveries/${row.id}/retry`).expect(
      200,
    );
  await runDeliveries();
  expect(await Delivery.countDocuments({ status: 'Sent' })).toBe(failed.length);
  await post(
    w.as.manager,
    `/automation/deliveries/${failed[0].id}/retry`,
  ).expect(409);
  expect(mailbox.messages).toHaveLength(failed.length);
});
replica(
  'scenario 9: a breakdown moves the booking to another machine',
  async () => {
    await w.machine();
    const spare = await w.machine({ engineHours: 5000 });
    const b = await allocated();
    const before = await slotOf(b);
    const duty = await dutyOf(b);
    await op(w.as.mechanic, 'reportBreakdown', {
      equipment: String(before.equipment),
      description: 'Hydraulic leak',
      machineDown: true,
    }).expect(201);
    await runEvents();
    const after = await reload(b);
    expect(after).toMatchObject({ status: 'Confirmed', allocated: true });
    expect(+after.startAt).toBe(+b.startAt);
    expect((await slotOf(b)).equipment).toEqual(spare._id);
    // The operator was fine, so the operator stays, with a new duty record.
    const next = await dutyOf(b);
    expect(next.employee).toEqual(duty.employee);
    expect(await M.OperatorAssignment.findById(duty._id)).toMatchObject({
      duty: 'Reassigned',
      status: 'Released',
    });
    expect(await M.Job.findById(duty.job)).toMatchObject({
      status: 'Cancelled',
    });
    expect(after.history.at(-1).action).toBe('reassign');
    const run = await AutomationRun.findOne({
      'entity.id': b._id,
      workflow: 'Rescheduling',
    });
    expect(run.reason).toContain('unavailable');
    // The farmer's time did not change, so there is nothing to tell them.
    expect(
      await Delivery.countDocuments({ event: 'booking.rescheduled' }),
    ).toBe(0);
    expect(await protectSchedule()).toMatchObject({ changed: 0, failed: 0 });
  },
);
replica(
  'without a spare, a new time is proposed and a manager decides',
  async () => {
    await w.machine();
    await allocated(1, 14);
    const only = await M.Equipment.findOne();
    const b = await reload(await M.Booking.findOne());
    await op(w.as.manager, 'rain', {
      startAt: w.at(1, 0).toISOString(),
      endAt: w.at(2, 0).toISOString(),
      reason: 'Heavy rain expected',
    }).expect(201);
    await runEvents();
    await protectSchedule();
    const list = await RescheduleProposal.find();
    expect(list).toHaveLength(1);
    // The confirmed appointment is untouched until someone decides.
    expect(+(await reload(b)).startAt).toBe(+b.startAt);
    expect(+list[0].startAt).toBeGreaterThanOrEqual(+w.at(2, 0));
    await op(w.as.staff, 'decideProposal', {
      proposal: list[0].id,
      decision: 'Accept',
    }).expect(403);
    await op(w.as.manager, 'decideProposal', {
      proposal: list[0].id,
      decision: 'Accept',
    }).expect(201);
    const moved = await reload(b);
    expect(+moved.startAt).toBe(+list[0].startAt);
    expect((await slotOf(b)).equipment).toEqual(only._id);
    expect(
      await Delivery.countDocuments({ event: 'booking.rescheduled' }),
    ).toBe(1);
    expect(
      await M.Notification.countDocuments({ event: 'duty.rescheduled' }),
    ).toBe(1);
    await op(w.as.manager, 'decideProposal', {
      proposal: list[0].id,
      decision: 'Reject',
    }).expect(409);
  },
);
replica('a rejected proposal is not raised again', async () => {
  await w.machine();
  const b = await allocated();
  await op(w.as.manager, 'rain', {
    village: w.village.id,
    startAt: w.at(1, 0).toISOString(),
    endAt: w.at(2, 0).toISOString(),
    reason: 'Cloudburst',
  }).expect(201);
  await protectSchedule();
  const proposal = await RescheduleProposal.findOne({ booking: b._id });
  await op(w.as.manager, 'decideProposal', {
    proposal: proposal.id,
    decision: 'Reject',
    note: 'The field drains well',
  }).expect(201);
  await protectSchedule();
  expect(await RescheduleProposal.countDocuments()).toBe(1);
  expect(+(await reload(b)).startAt).toBe(+b.startAt);
});
replica('an absent operator is replaced and both are told', async () => {
  await w.machine();
  const b = await allocated();
  const duty = await dutyOf(b);
  const name = await nameOf(duty);
  const other = name === 'amar' ? 'bina' : 'amar';
  await op(w.as.manager, 'absence', {
    employee: String(duty.employee),
    startAt: w.at(1, 0).toISOString(),
    endAt: w.at(2, 0).toISOString(),
    reason: 'Fever',
  }).expect(201);
  await runEvents();
  expect(await nameOf(await dutyOf(b))).toBe(other);
  const told = (who, event) =>
    M.Notification.countDocuments({ user: w.people[who].user._id, event });
  expect(await told(name, 'duty.cancelled')).toBe(1);
  expect(await told(other, 'duty.assigned')).toBe(1);
  // Neither may a dispatcher give the absent operator work by accident.
  const slot = await slotOf(b);
  await op(w.as.manager, 'reassign', {
    booking: b.id,
    equipment: String(slot.equipment),
    employee: String(duty.employee),
    reason: 'Prefers this one',
  }).expect(409);
  expect(await nameOf(await dutyOf(b))).toBe(other);
  await change({ rescheduling: { sameTime: 'propose' } });
  await op(w.as.manager, 'absence', {
    employee: String((await dutyOf(b)).employee),
    startAt: w.at(1, 0).toISOString(),
    endAt: w.at(2, 0).toISOString(),
    reason: 'Wedding',
  }).expect(201);
  await runEvents();
  await protectSchedule();
  // Nobody is left on that day: the plan is for the day after.
  expect(+(await RescheduleProposal.findOne()).startAt).toBeGreaterThanOrEqual(
    +w.at(2, 0),
  );
});
replica(
  'a manager moves reserved work in one step, or not at all',
  async () => {
    await w.machine();
    const first = await allocated(1, 10);
    const second = await allocated(1, 16);
    await op(w.as.manager, 'moveBooking', {
      booking: second.id,
      startAt: w.at(1, 11).toISOString(),
      endAt: w.at(1, 13).toISOString(),
      reason: 'Farmer asked',
    }).expect(409);
    expect(+(await reload(second)).startAt).toBe(+second.startAt);
    expect(await dutyOf(second)).toBeTruthy();
    await op(w.as.manager, 'moveBooking', {
      booking: first.id,
      startAt: w.at(2, 9).toISOString(),
      endAt: w.at(2, 11).toISOString(),
      reason: 'Farmer asked',
    }).expect(201);
    expect(+(await reload(first)).startAt).toBe(+w.at(2, 9));
    expect(+(await slotOf(first)).startAt).toBe(+w.at(2, 9) - 27 * 60000);
  },
);
replica(
  'scenario 10: only a confirmed measurement becomes a bill',
  async () => {
    await w.machine();
    const { b, job, duty } = await worked(2);
    expect(await M.Invoice.countDocuments()).toBe(0);
    expect(await M.OperatorAssignment.findById(duty._id)).toMatchObject({
      duty: 'Completed',
      status: 'Released',
    });
    await farmerConfirms().then((r) => expect(r.status).toBe(200));
    const invoice = await M.Invoice.findOne({ booking: b._id });
    expect(invoice).toMatchObject({
      quantity: 2,
      totalPaise: 20000,
      taxPaise: 0,
      status: 'Issued',
    });
    expect(invoice.dueAt - invoice.issuedAt).toBe(15 * 24 * hour);
    expect((await M.Job.findById(job)).status).toBe('Completed');
    expect(await Delivery.countDocuments({ event: 'invoice.issued' })).toBe(1);
  },
);
replica('an unusual measurement waits for a manager', async () => {
  await w.machine();
  const { b, job } = await worked(6);
  await farmerConfirms().then((r) => expect(r.status).toBe(200));
  expect(await M.Invoice.countDocuments()).toBe(0);
  expect((await M.Job.findById(job)).status).toBe('Awaiting verification');
  await op(w.as.manager, 'verifyJob', {
    job,
    decision: 'Approve',
    chargesPaise: 5000,
  }).expect(422);
  await op(w.as.manager, 'verifyJob', {
    job,
    decision: 'Approve',
    chargesPaise: 5000,
    chargesNote: 'Extra transport',
  }).expect(201);
  expect(await M.Invoice.findOne({ booking: b._id })).toMatchObject({
    totalPaise: 65000,
    chargesPaise: 5000,
    chargesNote: 'Extra transport',
  });
});
replica('scenario 11: a partial payment updates everything once', async () => {
  await w.machine();
  await worked(2);
  await farmerConfirms();
  const invoice = await M.Invoice.findOne();
  const body = {
    invoice: invoice.id,
    amountPaise: 5000,
    method: 'UPI',
    reference: 'UPI-778',
    idempotencyKey: randomUUID(),
  };
  await Promise.all([
    op(w.as.staff, 'payment', body),
    op(w.as.staff, 'payment', body),
  ]);
  expect(await M.Invoice.findById(invoice._id)).toMatchObject({
    paidPaise: 5000,
    status: 'Partially Paid',
  });
  expect(await M.Payment.countDocuments()).toBe(1);
  const mail = await Delivery.find({ event: 'payment.received' });
  expect(mail).toHaveLength(1);
  expect(Object.fromEntries(mail[0].payload.facts).Balance).toBe('₹150');
});
replica('payment reminders follow the due date, once per step', async () => {
  await w.machine();
  await worked(2);
  await farmerConfirms();
  const invoice = await M.Invoice.findOne();
  const settings = await getSettings();
  const at = (days) => +invoice.dueAt + days * 24 * hour + 1000;
  const sent = () => Delivery.countDocuments({ event: 'payment.reminder' });
  await sendReminders(settings, at(-1));
  expect(await sent()).toBe(0);
  await sendReminders(settings, at(0));
  await Promise.all([
    sendReminders(settings, at(0)),
    sendReminders(settings, at(1)),
  ]);
  expect(await sent()).toBe(1);
  await sendReminders(settings, at(20));
  expect(await sent()).toBe(2);
  expect(
    await M.Notification.countDocuments({ title: 'Payment still open' }),
  ).toBeGreaterThan(0);
  await M.Invoice.updateOne({}, { $set: { status: 'Paid' } });
  await sendReminders(settings, at(60));
  expect(await sent()).toBe(2);
});
replica(
  'scenario 12: the next service is planned from engine hours',
  async () => {
    const machine = await w.machine({
      engineHours: 230,
      serviceIntervalHours: 250,
    });
    const fresh = await w.machine({
      engineHours: 10,
      serviceIntervalHours: 250,
    });
    const settings = await getSettings();
    await Promise.all([sendReminders(settings), sendReminders(settings)]);
    await sendReminders(settings);
    const plans = await M.MaintenanceRecord.find();
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ dueHours: 250, kind: 'Preventive' });
    expect(plans[0].equipment).toEqual(machine._id);
    expect(plans[0].mechanic).toEqual(w.people.mechanic.employee._id);
    expect(
      await M.Notification.countDocuments({
        user: w.people.mechanic.user._id,
        event: 'repair.assigned',
      }),
    ).toBe(1);
    expect(fresh.engineHours).toBe(10);
  },
);
replica('unanswered duties and upcoming work are announced once', async () => {
  await w.machine();
  const b = await allocated();
  const now = +b.startAt - 6 * hour;
  await M.OperatorAssignment.collection.updateMany(
    {},
    { $set: { createdAt: new Date(now - 5 * hour) } },
  );
  const settings = await getSettings();
  await sendReminders(settings, now);
  await sendReminders(settings, now + 1000);
  for (const event of ['duty.reminder', 'manager.operator'])
    expect(await M.Notification.countDocuments({ event })).toBe(1);
});
replica(
  'summaries go out once, with money only for those who may see it',
  async () => {
    const noon = +w.at(0, 12);
    const settings = await getSettings();
    await sendReports(settings, noon);
    await sendReports(settings, noon + hour);
    const daily = await Delivery.find({ subject: 'Daily summary' });
    const text = (role) =>
      JSON.stringify(daily.find((d) => d.recipient.role === role)?.payload);
    expect(text('Owner')).toContain('Outstanding now');
    expect(text('Manager')).toContain('Requests received');
    expect(text('Manager')).not.toContain('Outstanding');
    expect(daily).toHaveLength(2);
    // 26 December 2026 is a Saturday; at 21:00 the day itself is reported.
    const at = Date.parse('2026-12-26T21:00:00+05:30');
    const p = periods(at, 20);
    expect(new Date(p.daily.from).toISOString()).toBe(
      '2026-12-25T18:30:00.000Z',
    );
    expect(new Date(p.weekly.from).toISOString()).toBe(
      '2026-12-13T18:30:00.000Z',
    );
    expect(new Date(p.monthly.from).toISOString()).toBe(
      '2026-10-31T18:30:00.000Z',
    );
  },
);
replica('only the Owner changes the rules; everything is audited', async () => {
  const { body } = await get(w.as.manager, '/automation/settings').expect(200);
  const { values, version } = body.data;
  const next = { ...values, confirmation: { auto: false } };
  const put = (agent, data) => call(agent, 'put', '/automation/settings', data);
  await put(w.as.manager, { version, values: next }).expect(403);
  await get(w.as.staff, '/automation/settings').expect(403);
  await put(w.as.owner, {
    version,
    values: { ...next, queue: { strict: true, maxAttempts: 0 } },
  }).expect(422);
  await put(w.as.owner, { version, values: next }).expect(200);
  await put(w.as.owner, { version, values: next }).expect(409);
  const log = await M.AuditLog.findOne({ resource: 'automation settings' });
  expect(log.after.confirmation).toEqual({ auto: false });
  await w.machine();
  const b = await w.book(w.at(1, 10), w.at(1, 12));
  await processQueue();
  expect((await reload(b)).status).toBe('Pending');
  await put(w.as.owner, { version: 1, values }).expect(200);
  await runEvents();
  expect((await reload(b)).status).toBe('Confirmed');
});
replica(
  'the queue can be inspected, explained and re-ordered on record',
  async () => {
    const machine = await w.machine({ status: 'Out of Service' });
    const a = await w.book(w.at(1, 10), w.at(1, 12));
    const b = await w.book(w.at(1, 10), w.at(1, 12));
    await processQueue();
    const queue = async () =>
      (await get(w.as.staff, '/automation/queue').expect(200)).body.data
        .waiting;
    expect((await queue()).map((q) => q.number)).toEqual([a.number, b.number]);
    await op(w.as.staff, 'prioritizeBooking', {
      booking: b.id,
      reason: 'Crop at risk',
    }).expect(403);
    await op(w.as.manager, 'prioritizeBooking', {
      booking: b.id,
      reason: 'Crop at risk',
    }).expect(201);
    expect((await queue())[0].number).toBe(b.number);
    machine.status = 'Available';
    await machine.save();
    await processQueue();
    expect((await reload(b)).status).toBe('Confirmed');
    expect((await reload(a)).status).toBe('Pending');
    const view = (
      await get(w.as.staff, `/automation/bookings/${b.id}`).expect(200)
    ).body.data;
    expect(view.duties).toHaveLength(1);
    expect(view.runs.map((r) => r.decision)).toContain(
      'Moved to the front of the queue',
    );
    expect(JSON.stringify(view)).not.toContain('@');
    await get(w.as.amar, `/automation/bookings/${b.id}`).expect(403);
    const log = await get(w.as.manager, '/operations/deliveries').expect(200);
    expect(JSON.stringify(log.body)).not.toMatch(/payload|secret/);
    await get(w.as.staff, '/operations/deliveries').expect(403);
  },
);
replica(
  'live notifications reach only the person they are for',
  async () => {
    const { app } = await import('../src/app.js');
    const { closeStreams } =
      await import('../src/modules/automation/stream.js');
    const { notify } = await import('../src/services/notify.js');
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    // Take the cookie the test browser holds.
    const cookie = w.as.amar.jar
      .getCookies({
        path: '/',
        domain: '127.0.0.1',
        secure: false,
        script: false,
      })
      .toValueString();
    const response = await fetch(base + '/automation/stream', {
      headers: { cookie },
    });
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let seen = '';
    const until = async (text) => {
      while (!seen.includes(text)) {
        const { done, value } = await reader.read();
        if (done) throw new Error('closed');
        seen += decoder.decode(value);
      }
    };
    await until('ready');
    await new Promise((resolve) => setTimeout(resolve, 500));
    await notify([w.people.bina.user._id], 'For Bina', 'x');
    await notify([w.people.amar.user._id], 'For Amar', 'y');
    await until('For Amar');
    expect(seen).not.toContain('For Bina');
    await closeStreams();
    await new Promise((resolve) => server.close(resolve));
    expect(mongoose.connection.readyState).toBe(1);
  },
  20000,
);
