import * as M from '../../models/index.js';
import { indiaTime, notify, notifyHolders } from '../../services/notify.js';
import { assert } from '../../utils/errors.js';
import { releaseAssignments, reserve } from '../operations/reservations.js';
import { transaction } from '../operations/shared.js';
import {
  considered,
  crosses,
  examine,
  explain,
  rainOver,
  resourcesOf,
} from './allocationEngine.js';
import { about, recordRun, reference } from './auditManager.js';
import {
  choose,
  loadPool,
  machineDown,
  nextSlot,
  operatorAway,
} from './availabilityCalendar.js';
import { bookingValues, farmerFacts, related } from './describe.js';
import { RescheduleProposal } from './models.js';
import { emailFarmer } from './notificationEngine.js';
import { withLease } from './retryManager.js';
import { active, getSettings } from './settings.js';
const minute = 60000;
const hour = 60 * minute;
const planned = { status: 'Confirmed', allocated: true };
const scheduledJob = (booking, session) =>
  M.Job.findOne({ booking, status: 'Scheduled' }).session(session);
/**
 * Gives a reserved booking other resources, another time, or both. The old duty
 * stays on record as reassigned, everyone concerned is told, and nothing is
 * released unless the new reservation succeeds.
 */
export async function rearrange(bookingId, plan, why, s) {
  const b = await M.Booking.findOne({ _id: bookingId, ...planned }).session(s);
  assert(b, 409, 'This booking is no longer waiting to start.');
  const job = await scheduledJob(b._id, s);
  assert(
    job || !plan.employee,
    409,
    'The work has already started or was cancelled.',
  );
  const was = { startAt: b.startAt, endAt: b.endAt };
  const startAt = plan.startAt || b.startAt;
  const endAt = plan.endAt || b.endAt;
  const moved = +startAt !== +b.startAt || +endAt !== +b.endAt;
  const previous = {
    machines: (
      await M.MachineAssignment.find({ booking: b._id, status: 'Assigned' })
        .populate('equipment', 'name code')
        .session(s)
    ).map((a) => `${a.equipment.name} (${a.equipment.code})`),
    operator:
      job && (await M.Employee.findById(job.employee).session(s).lean()),
  };
  await releaseAssignments(b, s, 'Reassigned', why.reason);
  if (job) {
    job.status = 'Cancelled';
    job.revision += 1;
    await job.save({ session: s });
  }
  b.startAt = startAt;
  b.endAt = endAt;
  b.allocated = false;
  b.history.push({
    action: moved ? 'reschedule' : 'reassign',
    reason: why.reason,
    actor: why.actor,
    at: new Date(),
    previousStart: was.startAt,
    previousEnd: was.endAt,
  });
  const sameOperator =
    previous.operator &&
    String(previous.operator._id) === String(plan.employee);
  const done = await reserve(
    b,
    {
      machines: plan.machines,
      employee: plan.employee,
      travelMinutes: plan.travelMinutes,
      instructions: job?.instructions,
      requiresVerification: job?.requiresVerification,
      photosRequired: job?.photosRequired,
      automated: true,
      check: why.check,
      ...(sameOperator
        ? {
            event: moved ? 'duty.rescheduled' : 'duty.updated',
            title: moved ? 'Duty rescheduled' : 'Duty updated',
          }
        : {}),
    },
    s,
  );
  if (previous.operator?.user && !sameOperator)
    await notify(
      [previous.operator.user],
      'Duty reassigned',
      `${b.number} · ${indiaTime(was.startAt)} · ${why.reason}`,
      { session: s, event: 'duty.cancelled', record: b, path: '/jobs' },
    );
  const now = {
    machines: done.machines.map((m) => `${m.name} (${m.code})`),
    operator: done.operator?.name,
  };
  const parts = await related(b);
  if (moved)
    await emailFarmer(parts.farmer, 'booking.rescheduled', {
      session: s,
      values: bookingValues(b, parts),
      facts: farmerFacts(b, parts, [
        ['Previous time', indiaTime(was.startAt)],
        ['Reason', why.reason],
      ]),
      record: b,
    });
  await notifyHolders(
    'dispatch:write',
    moved ? 'Booking rescheduled' : 'Duty reassigned',
    [
      b.number,
      indiaTime(b.startAt),
      now.machines.join(', '),
      now.operator,
      why.reason,
    ]
      .filter(Boolean)
      .join(' · '),
    {
      session: s,
      except: why.actor,
      event: 'manager.reschedule',
      record: b,
      facts: farmerFacts(b, parts, [
        ['Machine', now.machines.join(', ')],
        ['Operator', now.operator],
        ['Reason', why.reason],
      ]),
      path: `/bookings?find=${b.number}`,
    },
  );
  await RescheduleProposal.updateMany(
    { booking: b._id, status: 'Open', _id: { $ne: why.proposal } },
    { $set: { status: 'Expired', decidedAt: new Date() } },
    { session: s },
  );
  await recordRun(
    {
      workflow: 'Rescheduling',
      trigger: why.trigger,
      entity: about(b),
      before: { ...was, ...previous, operator: previous.operator?.name },
      after: { startAt, endAt, ...now, duty: done.duty?.number },
      decision: moved ? 'Moved to a new time' : 'Changed the resources',
      reason: [why.reason, why.explanation].filter(Boolean).join(' '),
      resources: why.resources,
      considered: why.considered,
      status: 'Succeeded',
      actor: why.actor,
    },
    s,
  );
  return b;
}
/** Repeats the availability rules for one plan inside the transaction. */
export const confirmPlan = (need, plan, booking, settings, s) => async () => {
  const only = {
    machines: plan.machines,
    employees: plan.employee ? [plan.employee] : [],
  };
  const window = { startAt: plan.startAt, endAt: plan.endAt };
  const pool = await loadPool(
    { ...need, from: plan.startAt, to: plan.endAt, only, ignore: booking._id },
    s,
  );
  const again = choose(need, window, pool, settings.allocation);
  assert(again.ok, 409, again.reason || 'This plan is no longer possible.');
  assert(
    again.travelMinutes <= plan.travelMinutes,
    409,
    'The travel time changed. Plan this booking again.',
  );
};
const planOf = (found, window) => ({
  machines: found.chosen.machines.map((m) => m._id),
  employee: found.chosen.operator?._id,
  travelMinutes: found.travelMinutes,
  startAt: window.startAt,
  endAt: window.endAt,
});
/** What stands in the way of a reserved booking, if anything. */
async function trouble(booking, job, machines, need, now) {
  const window = { startAt: booking.startAt, endAt: booking.endAt };
  const pool = await loadPool({
    categories: machines.map((m) => m.category),
    needsOperator: Boolean(job),
    from: booking.startAt,
    to: booking.endAt,
    ignore: booking._id,
    only: {
      machines: machines.map((m) => m._id),
      employees: job ? [job.employee] : [],
    },
  });
  for (const machine of machines) {
    const current = pool.machines.find((m) => machine._id.equals(m._id));
    const down = current
      ? machineDown(current, pool)
      : 'No longer in the fleet';
    if (down)
      return {
        cause: 'MACHINE',
        reason: `${machine.name} (${machine.code}) is unavailable: ${down.toLowerCase()}.`,
      };
  }
  if (job) {
    const person = pool.operators[0];
    const away = person
      ? operatorAway(person, window, pool)
      : 'No longer employed';
    if (away)
      return {
        cause: 'OPERATOR',
        reason: `${person?.name || 'The operator'} is unavailable: ${away.toLowerCase()}.`,
      };
  }
  const rain = (
    await rainOver(need, { from: booking.startAt, to: booking.endAt })
  )[0];
  if (rain) return { cause: 'RAIN', reason: `Rain: ${rain.reason}` };
  // Someone is still working elsewhere past the planned end.
  const running = await M.Job.findOne({
    status: 'In Progress',
    booking: { $ne: booking._id },
    $or: [
      { equipment: { $in: machines.map((m) => m._id) } },
      ...(job ? [{ employee: job.employee }] : []),
    ],
  })
    .populate('booking', 'number endAt')
    .lean();
  if (
    running?.booking &&
    running.booking.endAt < now &&
    booking.startAt - now < 60 * minute
  )
    return {
      cause: 'DELAY',
      reason: `The job before it (${running.booking.number}) is running late.`,
    };
}
const once = async (run) => Boolean(await recordRun(run));
async function repair(booking, settings, now) {
  const policy = settings.rescheduling;
  const job = await scheduledJob(booking._id, null);
  const slots = await M.MachineAssignment.find({
    booking: booking._id,
    status: 'Assigned',
  })
    .populate('equipment', 'name code category')
    .lean();
  const machines = slots.map((s) => s.equipment);
  const parts = await related(booking);
  const problem = await trouble(
    booking,
    job,
    machines,
    { needsOperator: Boolean(job), village: parts.village },
    now,
  );
  if (!problem) return 'fine';
  const entity = about(booking);
  const same = {
    booking: booking._id,
    cause: problem.cause,
    currentStart: booking.startAt,
  };
  const escalate = async (text) => {
    const reason = `${problem.reason} ${text}`;
    const first = await once({
      key: `escalated:${booking._id}:${problem.cause}:${+booking.startAt}`,
      workflow: 'Rescheduling',
      trigger: problem.cause,
      entity,
      decision: 'Handed to a manager',
      reason,
      status: 'Escalated',
    });
    if (first)
      await notifyHolders(
        'dispatch:write',
        'Booking needs a new plan',
        `${booking.number} · ${reason}`,
        {
          event: 'manager.allocation',
          record: booking,
          facts: farmerFacts(booking, parts),
          path: '/automation?tab=proposals',
        },
      );
    return 'escalated';
  };
  const examined = await examine(booking, settings);
  if (examined.issue) return escalate(examined.issue.reason);
  const need = {
    ...examined.need,
    prefer: [...machines.map((m) => m._id), job?.employee].map(String),
  };
  const window = { startAt: booking.startAt, endAt: booking.endAt };
  const horizon = {
    from: booking.startAt,
    to: new Date(+booking.startAt + settings.allocation.searchDays * 24 * hour),
  };
  const pool = await loadPool({ ...need, ...horizon, ignore: booking._id });
  const rain = await rainOver(need, horizon);
  const wet = (slot) => rain.some((r) => crosses(r, slot));
  let found = !wet(window) && choose(need, window, pool, settings.allocation);
  let target = window;
  if (!found?.ok) {
    found = nextSlot(need, window, pool, settings.allocation, wet);
    if (!found) return escalate('No other time is free.');
    target = { startAt: found.startAt, endAt: found.endAt };
  }
  const moved = +target.startAt !== +window.startAt;
  const plan = planOf(found, target);
  const why = {
    reason: problem.reason,
    trigger: problem.cause,
    resources: resourcesOf(found),
    considered: considered(found),
  };
  const explanation = explain(found, settings);
  if (policy[moved ? 'newTime' : 'sameTime'] === 'automatic') {
    await transaction((s) =>
      rearrange(
        booking._id,
        plan,
        {
          ...why,
          explanation,
          check: confirmPlan(need, plan, booking, settings, s),
        },
        s,
      ),
    );
    return 'changed';
  }
  // One question per problem: a manager's no is not asked again.
  if (
    await RescheduleProposal.exists({
      ...same,
      status: { $in: ['Open', 'Rejected'] },
    })
  )
    return 'proposed';
  await transaction(async (s) => {
    const [proposal] = await RescheduleProposal.create(
      [
        {
          number: reference('RP'),
          ...same,
          job: job?._id,
          reason: problem.reason,
          currentEnd: booking.endAt,
          ...plan,
        },
      ],
      { session: s },
    );
    const text = moved
      ? `New time: ${indiaTime(target.startAt)}.`
      : 'Other resources are free at the same time.';
    await recordRun(
      {
        workflow: 'Rescheduling',
        entity,
        before: window,
        after: { ...target, proposal: proposal.number },
        decision: 'Proposed to a manager',
        ...why,
        status: 'Proposed',
      },
      s,
    );
    await notifyHolders(
      'dispatch:write',
      'Change to approve',
      `${booking.number} · ${problem.reason} ${text}`,
      {
        session: s,
        event: 'manager.reschedule',
        record: booking,
        facts: farmerFacts(booking, parts),
        path: '/automation?tab=proposals',
      },
    );
  });
  return 'proposed';
}
/** Checks everything reserved for the coming days and repairs what broke. */
export async function protectSchedule(now = new Date()) {
  const settings = await getSettings();
  if (!active(settings) || !settings.rescheduling.enabled)
    return { skipped: true };
  const pass = await withLease(
    'allocation',
    async () => {
      const open = await RescheduleProposal.find({ status: 'Open' })
        .populate('booking', 'status allocated startAt')
        .lean();
      const stale = open.filter(
        ({ booking: b, currentStart, startAt }) =>
          b?.status !== 'Confirmed' ||
          !b.allocated ||
          +b.startAt !== +currentStart ||
          startAt <= now,
      );
      if (stale.length)
        await RescheduleProposal.updateMany(
          { _id: { $in: stale.map((p) => p._id) }, status: 'Open' },
          { $set: { status: 'Expired', decidedAt: now } },
        );
      const bookings = await M.Booking.find({
        ...planned,
        startAt: {
          $gt: now,
          $lt: new Date(+now + settings.rescheduling.horizonHours * hour),
        },
      }).sort({ requestedAt: 1, _id: 1 });
      const tally = { changed: 0, proposed: 0, escalated: 0, failed: 0 };
      // The oldest request chooses first when several lost the same machine.
      for (const booking of bookings) {
        try {
          const outcome = await repair(booking, settings, now);
          if (outcome in tally) tally[outcome] += 1;
        } catch (error) {
          // A conflict means the plan changed meanwhile; the next pass sees it.
          if (error.status !== 409) {
            tally.failed += 1;
            console.error(
              `Rescheduling of ${booking.number} failed:`,
              error.message,
            );
          }
        }
      }
      return tally;
    },
    { wait: 10000 },
  );
  return pass.skipped ? pass : pass.result;
}
