import * as M from '../../models/index.js';
import { indiaTime, notify, notifyHolders } from '../../services/notify.js';
import { day as onlyDate } from '../operations/billing.js';
import { transaction } from '../operations/shared.js';
import { about, recordRun } from './auditManager.js';
import { bookingValues, farmerFacts, related } from './describe.js';
import { emailFarmer, rupees } from './notificationEngine.js';
const minute = 60000;
const hour = 60 * minute;
const day = 24 * hour;
/**
 * Every reminder has a key, so running this often, on several servers, or
 * again after a restart still sends each one once.
 */
async function duties(now, { duties: rules }) {
  const open = await M.OperatorAssignment.find({
    status: 'Assigned',
    duty: { $in: ['Assigned', 'Acknowledged', 'En Route'] },
    number: { $exists: true },
    // The assignment starts with the travel time, never after the work.
    startAt: { $lt: new Date(now + 72 * hour) },
    endAt: { $gt: new Date(now) },
  })
    .populate('booking')
    .populate('employee', 'name user');
  for (const duty of open) {
    const b = duty.booking;
    if (!b || b.startAt <= now) continue;
    const text = `${b.number} · ${indiaTime(b.startAt)}`;
    // Someone told an hour ago does not need the same message again.
    if (
      b.startAt - now <= rules.reminderHours * hour &&
      now - duty.createdAt > hour
    )
      await notify([duty.employee.user], 'Upcoming duty', text, {
        key: `duty-reminder:${duty._id}`,
        event: 'duty.reminder',
        record: b,
        facts: farmerFacts(b, await related(b)),
        path: '/jobs/' + duty.job,
      });
    if (
      duty.duty === 'Assigned' &&
      now - duty.createdAt > rules.escalateMinutes * minute &&
      b.startAt - now <= Math.max(rules.reminderHours, 12) * hour
    )
      await notifyHolders(
        'dispatch:write',
        'Duty not acknowledged',
        `${duty.employee.name} has not answered ${text}.`,
        {
          key: `unanswered:${duty._id}`,
          event: 'manager.operator',
          record: b,
          path: `/bookings?find=${b.number}`,
        },
      );
  }
}
async function payments(now, { reminders }) {
  if (!reminders.payments || !reminders.paymentDays.length) return;
  const steps = [...reminders.paymentDays].sort((a, b) => a - b);
  const bills = await M.Invoice.find({
    status: { $in: ['Issued', 'Partially Paid'] },
    dueAt: { $lte: new Date(now - steps[0] * day) },
  }).populate('farmer');
  for (const bill of bills) {
    const late = Math.floor((now - bill.dueAt) / day);
    // After a pause only the latest step is sent, not every one that was missed.
    const step = steps.filter((d) => d <= late).at(-1);
    const last = step === steps.at(-1);
    const balance = rupees(bill.totalPaise - bill.paidPaise);
    await transaction(async (session) => {
      const run = await recordRun(
        {
          key: `payment-reminder:${bill._id}:${step}`,
          workflow: 'Payment reminder',
          trigger: 'Due date',
          entity: about(bill),
          decision: last ? 'Handed to a manager' : 'Farmer reminded',
          reason: `${balance} is open, ${late} days after the due date.`,
          status: last ? 'Escalated' : 'Succeeded',
        },
        session,
      );
      if (!run) return;
      const emailed = await emailFarmer(bill.farmer, 'payment.reminder', {
        session,
        values: { invoice: bill.number },
        facts: [
          ['Invoice', bill.number],
          ['Total', rupees(bill.totalPaise)],
          ['Paid', rupees(bill.paidPaise)],
          ['Balance', balance],
          ['Pay by', onlyDate(bill.dueAt)],
        ],
        record: bill,
        key: `payment-reminder:${bill._id}:${step}`,
      });
      if (emailed)
        await M.Invoice.updateOne(
          { _id: bill._id },
          { $set: { lastReminderAt: new Date(now) } },
          { session },
        );
      if (!emailed || last)
        await notifyHolders(
          'billing:write',
          last ? 'Payment still open' : 'Call the farmer about a payment',
          `${bill.number} · ${bill.farmer?.name || ''} ${bill.farmer?.phone || ''} · ${balance}`,
          {
            session,
            event: 'manager.payment',
            record: bill,
            path: `/billing?find=${bill.number}`,
          },
        );
    });
  }
}
async function tools(now, { reminders }) {
  if (!reminders.tools) return;
  const late = await M.Deposit.find({
    status: 'Held',
    dueAt: { $lt: new Date(now) },
  })
    .populate('booking')
    .populate('farmer')
    .populate('equipment', 'name code');
  for (const deposit of late) {
    const days = Math.floor((now - deposit.dueAt) / day);
    // A week of daily messages; after that it stays in the overdue list.
    if (days > 7 || !deposit.booking) continue;
    const parts = await related(deposit.booking);
    if (days % 3 === 0)
      await emailFarmer(deposit.farmer, 'tool.return', {
        values: bookingValues(deposit.booking, parts),
        facts: [
          ['Machine', deposit.equipment?.name],
          ['End', indiaTime(deposit.dueAt)],
        ].filter(([, value]) => value),
        record: deposit.booking,
        key: `tool-return:${deposit._id}:${days}`,
      });
    await notifyHolders(
      'billing:write',
      'Tool not returned',
      `${deposit.equipment?.name || 'Tool'} · ${deposit.farmer?.name || ''} ${deposit.farmer?.phone || ''} · due ${indiaTime(deposit.dueAt)}`,
      {
        key: `tool:${deposit._id}:${days}`,
        event: 'tool.overdue',
        record: deposit.booking,
        path: '/tools',
      },
    );
  }
}
/** Plans the next service of machines with an interval, and warns before it is due. */
async function service(_now, { reminders }) {
  if (!reminders.service) return;
  const machines = await M.Equipment.find({
    deletedAt: null,
    serviceIntervalHours: { $gt: 0 },
  });
  for (const machine of machines) {
    const planned = await M.MaintenanceRecord.exists({
      equipment: machine._id,
      kind: 'Preventive',
      status: { $in: ['Planned', 'In Progress', 'Awaiting approval'] },
    });
    if (planned) continue;
    const last = await M.MaintenanceRecord.findOne({
      equipment: machine._id,
      kind: 'Preventive',
      status: 'Completed',
      completedHours: { $exists: true },
    }).sort({ completedAt: -1 });
    const every = machine.serviceIntervalHours;
    // Without a recorded service the next full interval on the meter counts.
    const dueHours = last
      ? last.completedHours + every
      : Math.ceil((machine.engineHours + 0.01) / every) * every;
    if (dueHours - machine.engineHours > reminders.serviceLeadHours) continue;
    await transaction(async (session) => {
      const mechanics = await M.Employee.find({
        jobTitle: 'Mechanic',
        active: true,
        deletedAt: null,
      })
        .sort({ name: 1 })
        .session(session);
      const open = await M.MaintenanceRecord.aggregate([
        {
          $match: {
            mechanic: { $in: mechanics.map((m) => m._id) },
            status: { $in: ['Planned', 'In Progress'] },
          },
        },
        { $group: { _id: '$mechanic', count: { $sum: 1 } } },
      ]).session(session);
      const busy = (m) => open.find((o) => o._id.equals(m._id))?.count || 0;
      const mechanic = mechanics.sort((a, b) => busy(a) - busy(b))[0];
      const run = await recordRun(
        {
          key: `service-plan:${machine._id}:${dueHours}`,
          workflow: 'Maintenance',
          trigger: 'Engine hours',
          entity: about(machine),
          decision: 'Service planned',
          reason: `The meter shows ${machine.engineHours} h and the service is due at ${dueHours} h. ${mechanic ? `${mechanic.name} has the least open work.` : 'No mechanic is available.'}`,
          status: mechanic ? 'Succeeded' : 'Escalated',
        },
        session,
      );
      if (!run) return;
      const text = `${machine.code} · ${machine.name} · due at ${dueHours} h, now ${machine.engineHours} h`;
      await M.MaintenanceRecord.create(
        [
          {
            equipment: machine._id,
            mechanic: mechanic?._id,
            description: `Regular service at ${dueHours} h`,
            kind: 'Preventive',
            dueHours,
          },
        ],
        { session },
      );
      const options = {
        session,
        event: 'repair.assigned',
        record: machine,
        path: '/maintenance',
      };
      if (mechanic?.user)
        await notify([mechanic.user], 'Service assigned', text, options);
      else
        await notifyHolders(
          'maintenance:verify',
          'Service needs a mechanic',
          text,
          options,
        );
    });
  }
}
async function followUps(now, { reminders }) {
  const jobs = await M.Job.find({
    status: 'Awaiting confirmation',
    completedAt: { $lt: new Date(now - reminders.confirmationHours * hour) },
  })
    .populate('booking', 'number')
    .populate({ path: 'employee', select: 'name' });
  for (const job of jobs)
    await notifyHolders(
      'dispatch:write',
      'Farmer has not confirmed the work',
      `${job.booking?.number} · finished ${indiaTime(job.completedAt)}. The bill waits for this.`,
      {
        key: `unconfirmed:${job._id}:${job.revision}`,
        event: 'manager.verify',
        ...(job.booking ? { record: job.booking } : {}),
        path: `/bookings?find=${job.booking?.number || ''}`,
      },
    );
  const reports = await M.MaintenanceRecord.find({
    status: 'Reported',
    machineDown: true,
    createdAt: { $lt: new Date(now - 2 * hour) },
  }).populate('equipment', 'name code');
  for (const report of reports)
    await notifyHolders(
      'dispatch:write',
      'Breakdown nobody has taken',
      `${report.equipment?.code} · ${report.equipment?.name} · ${report.description}`,
      {
        key: `untaken:${report._id}`,
        event: 'manager.breakdown',
        ...(report.equipment ? { record: report.equipment } : {}),
        path: '/maintenance?status=Reported',
      },
    );
}
export async function sendReminders(settings, now = Date.now()) {
  const errors = [];
  for (const step of [duties, payments, tools, service, followUps])
    // One kind of reminder failing must not silence the others.
    await step(now, settings).catch((error) => errors.push(error));
  if (errors.length) throw errors[0];
}
