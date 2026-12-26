import mongoose from 'mongoose';
import * as M from '../../models/index.js';
import { indiaTime, notify, notifyHolders } from '../../services/notify.js';
import { assert } from '../../utils/errors.js';
import { reserve } from '../operations/reservations.js';
import { about, recordRun } from './auditManager.js';
import { choose, loadPool, nextSlot } from './availabilityCalendar.js';
import { bookingValues, farmerFacts, related } from './describe.js';
import { Disruption } from './models.js';
import { emailFarmer } from './notificationEngine.js';
import { withLease } from './retryManager.js';
import { active, getSettings } from './settings.js';
const minute = 60000;
const hour = 60 * minute;
const day = 24 * hour;
const waiting = {
  status: { $in: ['Pending', 'Confirmed'] },
  allocated: { $ne: true },
  'queue.state': { $in: ['Queued', 'Waiting'] },
};
const rank = (b) =>
  // A manager's audited decision comes first; otherwise the order of arrival.
  b.queue.expeditedAt ? [0, +b.queue.expeditedAt] : [1, +b.requestedAt];
export const inOrder = (a, b) =>
  rank(a)[0] - rank(b)[0] ||
  rank(a)[1] - rank(b)[1] ||
  String(a._id).localeCompare(String(b._id));
/** Everyone in the queue, oldest request first. The server recorded the times. */
export async function queueOrder() {
  const rows = await M.Booking.find(waiting)
    .select('requestedAt queue startAt')
    .lean();
  return rows.sort(inOrder);
}
/** Amount to expect, in paise. The bill uses the confirmed measurement. */
export function estimate(quantity, ratePaise, discountPaise = 0) {
  return Math.max(0, Math.round(quantity * ratePaise) - discountPaise);
}
export const needsOperator = (service) =>
  service.withOperator ?? service.unit !== 'Day';
export const workHours = (service, quantity) =>
  service.unit === 'Hour'
    ? quantity
    : service.unit === 'Acre' && service.acresPerHour
      ? Number((quantity / service.acresPerHour).toFixed(2))
      : undefined;
const issue = (code, reason) => ({ issue: { code, reason } });
/**
 * Validates the request and works out what it needs. Anything a person has to
 * decide or complete comes back as an issue instead of a guess.
 */
export async function examine(booking, settings) {
  const parts = await related(booking);
  const { farmer, service } = parts;
  let { field, village } = parts;
  if (!farmer || farmer.deletedAt)
    return issue('FARMER', 'The farmer record is no longer active.');
  if (!service?.active || service.deletedAt)
    return issue('SERVICE', 'This rental service is no longer offered.');
  if (booking.startAt <= new Date())
    return issue(
      'EXPIRED',
      'The requested time passed before resources were free.',
    );
  const operator = needsOperator(service);
  if (operator && !field) {
    // With one field there is nothing to ask.
    const own = await M.Field.find({ farmer: farmer._id, deletedAt: null })
      .limit(2)
      .lean();
    if (own.length !== 1)
      return issue('FIELD', 'Choose the field where the work is needed.');
    field = own[0];
    village = await M.Village.findById(field.village).lean();
  }
  if (!service.categories.length)
    return issue(
      'SERVICE_SETUP',
      'Choose the equipment categories of this service.',
    );
  if (
    operator &&
    service.categories.length > 1 &&
    service.implementCategories === undefined
  )
    return issue(
      'SERVICE_SETUP',
      'Say which equipment categories of this service are implements.',
    );
  if (operator && !settings.allocation.assignOperators)
    return issue('OPERATOR_MANUAL', 'Operators are assigned by a dispatcher.');
  if (
    operator &&
    service.unit === 'Acre' &&
    booking.quantity > field.areaAcres * 1.05
  )
    return issue(
      'AREA',
      `The request is for ${booking.quantity} acres, but the field has ${field.areaAcres}.`,
    );
  const hours = workHours(service, booking.quantity);
  if (hours && hours * hour > booking.endAt - booking.startAt + minute)
    return issue(
      'DURATION',
      `The work needs about ${hours} hours, longer than the requested time.`,
    );
  const attached = (service.implementCategories || []).map(String);
  const main = service.categories.filter((c) => !attached.includes(String(c)));
  const implement = service.categories.filter((c) =>
    attached.includes(String(c)),
  );
  return {
    about: { ...parts, field, village },
    field,
    need: {
      village,
      needsOperator: operator,
      categories: service.categories,
      kinds: [
        { label: 'suitable machine', categories: main },
        { label: 'suitable implement', categories: implement },
      ].filter((k) => k.categories.length),
    },
  };
}
export const crosses = (a, b) => a.startAt < b.endAt && a.endAt > b.startAt;
/** Rain declared for this village, or for the whole area. */
export async function rainOver(need, { from, to }, session = null) {
  if (!need.needsOperator) return [];
  return Disruption.find({
    kind: 'Rain',
    status: 'Active',
    startAt: { $lt: to },
    endAt: { $gt: from },
    $or: [{ village: null }, { village: need.village?._id }],
  })
    .session(session)
    .lean();
}
/** The candidates as they are written into the decision log. */
export const considered = (found) => ({
  machines: found.machines.map(({ label, options }) => ({
    label,
    options: options
      .slice(0, 10)
      .map(({ row, score, ...o }) => (void row, void score, o)),
  })),
  operators: found.operators
    .slice(0, 10)
    .map(({ row, score, ...o }) => (void row, void score, o)),
});
const rules = {
  leastUsed: 'the machine with the fewest engine hours',
  nearest: 'the machine with the shortest travel',
  balanced: 'the operator with the least planned work',
};
export function explain(found, { allocation }) {
  const { machines, operator } = found.chosen;
  return [
    `${machines.map((m) => `${m.name} (${m.code})`).join(' and ')}: ${rules[allocation.machineRule]} among those free.`,
    operator &&
      `${operator.name}: ${allocation.operatorRule === 'nearest' ? 'the operator with the shortest travel' : rules.balanced} among those free.`,
    `${found.travelMinutes} minutes are kept for travel.`,
  ]
    .filter(Boolean)
    .join(' ');
}
export const resourcesOf = (found) => ({
  machines: found.chosen.machines.map((m) => ({
    id: m._id,
    name: m.name,
    code: m.code,
  })),
  operator: found.chosen.operator && {
    id: found.chosen.operator._id,
    name: found.chosen.operator.name,
  },
  travelMinutes: found.travelMinutes,
});
/**
 * Moves a request to another queue state. The change, its explanation and its
 * messages commit together, and only when something actually changed.
 */
async function park(booking, state, { code, reason }, extra = {}) {
  const { slot, found, attempts } = extra;
  const set = {
    'queue.state': state,
    'queue.code': code,
    'queue.reason': reason,
    'queue.checkedAt': new Date(),
    ...(attempts !== undefined ? { 'queue.attempts': attempts } : {}),
    ...(slot
      ? {
          'queue.suggestedStart': slot.startAt,
          'queue.suggestedEnd': slot.endAt,
        }
      : {}),
  };
  const update = {
    $set: set,
    ...(slot
      ? {}
      : { $unset: { 'queue.suggestedStart': 1, 'queue.suggestedEnd': 1 } }),
  };
  const target = { _id: booking._id, ...waiting };
  if (booking.queue.state === state && booking.queue.code === code) {
    await M.Booking.updateOne(target, update, { timestamps: false });
    return;
  }
  await mongoose.connection.transaction(async (session) => {
    const { modifiedCount } = await M.Booking.updateOne(
      target,
      { ...update, $set: { ...set, 'queue.since': new Date() } },
      { session },
    );
    if (!modifiedCount) return;
    await recordRun(
      {
        workflow: 'Allocation',
        trigger: 'Queue',
        entity: about(booking),
        before: { state: booking.queue.state, code: booking.queue.code },
        after: { state, code },
        decision:
          state === 'Waiting'
            ? 'Kept in the waiting queue'
            : 'Handed to a person',
        reason:
          reason +
          (slot ? ` The next free time is ${indiaTime(slot.startAt)}.` : ''),
        ...(found ? { considered: considered(found) } : {}),
        status: state === 'Waiting' ? 'Waiting' : 'Escalated',
      },
      session,
    );
    const parts = await related(booking);
    const facts = farmerFacts(booking, parts, [['Reason', reason]]);
    if (state === 'Waiting' && code !== 'OLDER_FIRST')
      await emailFarmer(parts.farmer, 'request.waiting', {
        session,
        values: bookingValues(booking, parts),
        facts: farmerFacts(booking, parts),
        record: booking,
        key: `waiting:${booking._id}`,
      });
    if (state === 'Attention' || code !== 'OLDER_FIRST')
      await notifyHolders(
        state === 'Attention' ? 'bookings:approve' : 'dispatch:write',
        state === 'Attention'
          ? 'Request needs a decision'
          : 'Allocation is waiting',
        `${booking.number} · ${reason}`,
        {
          session,
          event: 'manager.allocation',
          record: booking,
          facts,
          path: '/automation?tab=queue',
          key: `park:${booking._id}:${code}:${+booking.startAt}`,
        },
      );
  });
}
/** Reserves everything and confirms the booking, or changes nothing at all. */
async function commit(booking, examined, found, settings) {
  return mongoose.connection.transaction(async (session) => {
    const b = await M.Booking.findOne({
      _id: booking._id,
      ...waiting,
    }).session(session);
    if (!b) return false;
    const { need, field } = examined;
    const window = { startAt: b.startAt, endAt: b.endAt };
    assert(
      +b.startAt === +booking.startAt && +b.endAt === +booking.endAt,
      409,
      'The booking changed.',
    );
    if (!b.field && field) b.field = field._id;
    const before = { status: b.status, state: b.queue.state };
    const confirming = b.status === 'Pending';
    if (confirming) {
      b.status = 'Confirmed';
      b.history.push({
        action: 'confirm',
        reason: 'Confirmed automatically with machine and operator reserved',
        at: new Date(),
        previousStart: b.startAt,
        previousEnd: b.endAt,
      });
    }
    const { machines, operator } = found.chosen;
    const only = {
      machines: machines.map((m) => m._id),
      employees: operator ? [operator._id] : [],
    };
    const reserved = await reserve(
      b,
      {
        machines: only.machines,
        employee: operator?._id,
        travelMinutes: found.travelMinutes,
        automated: true,
        check: async () => {
          const pool = await loadPool(
            { ...need, from: b.startAt, to: b.endAt, only },
            session,
          );
          const again = choose(need, window, pool, settings.allocation);
          assert(
            again.ok && again.travelMinutes <= found.travelMinutes,
            409,
            'Availability changed during the reservation.',
          );
        },
      },
      session,
    );
    await recordRun(
      {
        workflow: 'Allocation',
        trigger: 'Queue',
        entity: about(b),
        before,
        after: {
          status: b.status,
          state: 'Allocated',
          duty: reserved.duty?.number,
        },
        decision: confirming
          ? 'Confirmed and reserved'
          : 'Reserved for a confirmed booking',
        reason: explain(found, settings),
        resources: resourcesOf(found),
        considered: considered(found),
        status: 'Succeeded',
        attempt: (b.queue.attempts || 0) + 1,
      },
      session,
    );
    const team = [
      ['Machine', machines.map((m) => `${m.name} (${m.code})`).join(', ')],
      ['Operator', operator?.name],
    ];
    const facts = farmerFacts(b, examined.about, team);
    if (confirming) {
      await emailFarmer(examined.about.farmer, 'booking.confirmed', {
        session,
        values: bookingValues(b, examined.about),
        facts: [
          ...facts,
          [
            'Estimate',
            `₹${(estimate(b.quantity, b.agreedRatePaise, b.discountPaise) / 100).toLocaleString('en-IN')}`,
          ],
        ],
        record: b,
        key: `confirmed:${b._id}:${+b.startAt}`,
      });
      const text = `${b.number} · ${indiaTime(b.startAt)} · ${team[0][1]}${operator ? ' · ' + operator.name : ''}`;
      await notify([b.createdBy], 'Booking confirmed', text, {
        session,
        event: 'booking.changed',
        record: b,
        facts,
        path: `/bookings?find=${b.number}`,
      });
      await notifyHolders('dispatch:write', 'Booking confirmed', text, {
        session,
        except: b.createdBy,
        event: 'manager.confirmed',
        record: b,
        facts,
        path: `/bookings?find=${b.number}`,
      });
    }
    return true;
  });
}
const contested = (older, younger) =>
  crosses(older, younger) &&
  (older.code === 'NO_OPERATOR'
    ? younger.needsOperator
    : older.categories.some((c) => younger.categories.includes(c)));
async function processOne(booking, settings, held) {
  const examined = await examine(booking, settings);
  if (examined.issue) {
    await park(booking, 'Attention', examined.issue);
    return 'attention';
  }
  const { need } = examined;
  const window = { startAt: booking.startAt, endAt: booking.endAt };
  const wants = {
    ...window,
    needsOperator: need.needsOperator,
    categories: need.categories.map(String),
  };
  const hold = (code) => held.push({ ...wants, code, number: booking.number });
  if (settings.queue.strict) {
    const older = held.find((h) => contested(h, wants));
    if (older) {
      hold(older.code);
      await park(booking, 'Waiting', {
        code: 'OLDER_FIRST',
        reason: `An earlier request (${older.number}) is waiting for the same resources.`,
      });
      return 'waiting';
    }
  }
  for (let attempt = 1; ; attempt += 1) {
    const horizon = {
      from: booking.startAt,
      to: new Date(+booking.startAt + settings.allocation.searchDays * day),
    };
    const rain = await rainOver(need, horizon);
    const wet = (slot) => rain.some((r) => crosses(r, slot));
    const pool = await loadPool({ ...need, ...horizon });
    const found = wet(window)
      ? {
          machines: [],
          operators: [],
          code: 'RAIN',
          reason: 'Field work is on hold because of rain.',
        }
      : choose(need, window, pool, settings.allocation);
    if (found.code === 'TOO_LATE') {
      await park(booking, 'Attention', found, { found });
      return 'attention';
    }
    if (!found.ok) {
      if (found.code !== 'RAIN') hold(found.code);
      await park(booking, 'Waiting', found, {
        found,
        slot: nextSlot(need, window, pool, settings.allocation, wet),
      });
      return 'waiting';
    }
    try {
      return (await commit(booking, examined, found, settings))
        ? 'allocated'
        : 'skipped';
    } catch (error) {
      // Someone took a resource in between: look again, a few times.
      if (error.status !== 409 || attempt >= 3) {
        hold('NO_MACHINE');
        throw error;
      }
    }
  }
}
/**
 * One pass over the queue in order of arrival. Requests nobody can serve yet
 * stay where they are; the ones behind them go on unless they want the same
 * resources at the same time.
 */
export async function processQueue() {
  const settings = await getSettings();
  if (!active(settings)) return { skipped: true };
  const pass = await withLease(
    'allocation',
    async () => {
      const tally = { allocated: 0, waiting: 0, attention: 0, failed: 0 };
      const held = [];
      for (const { _id } of await queueOrder()) {
        const booking = await M.Booking.findOne({ _id, ...waiting });
        if (!booking) continue;
        // Without automatic confirmation only bookings a person confirmed continue.
        if (booking.status === 'Pending' && !settings.confirmation.auto)
          continue;
        try {
          const outcome = await processOne(booking, settings, held);
          if (outcome in tally) tally[outcome] += 1;
        } catch (error) {
          tally.failed += 1;
          console.error(
            `Allocation of ${booking.number} failed:`,
            error.message,
          );
          const attempts = (booking.queue.attempts || 0) + 1;
          const stop = attempts >= settings.queue.maxAttempts;
          await park(
            booking,
            stop ? 'Attention' : 'Waiting',
            {
              code: 'ERROR',
              reason: stop
                ? 'Automatic allocation failed repeatedly.'
                : 'Automatic allocation will be tried again.',
            },
            { attempts },
          );
        }
      }
      return tally;
    },
    { wait: 10000 },
  );
  return pass.skipped ? pass : pass.result;
}
