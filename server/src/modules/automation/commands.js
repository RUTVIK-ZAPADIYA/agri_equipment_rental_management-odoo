import { z } from 'zod';
import * as M from '../../models/index.js';
import { assert } from '../../utils/errors.js';
import { indiaTime, notifyHolders } from '../../services/notify.js';
import { create, date, form, id, label, one } from '../operations/shared.js';
import { examine } from './allocationEngine.js';
import { about, recordRun } from './auditManager.js';
import { choose, loadPool } from './availabilityCalendar.js';
import { emit } from './eventDispatcher.js';
import { Disruption, RescheduleProposal } from './models.js';
import { confirmPlan, rearrange } from './schedulingEngine.js';
import { getSettings } from './settings.js';
const permission = 'dispatch:write';
const period = (d) => {
  const startAt = new Date(d.startAt);
  const endAt = new Date(d.endAt);
  assert(endAt > startAt, 422, 'The end must follow the start.');
  assert(endAt > new Date(), 422, 'Choose a period that has not ended.');
  assert(endAt - startAt <= 366 * 86400000, 422, 'Choose at most one year.');
  return { startAt, endAt };
};
const waiting = (booking, s) =>
  one(
    M.Booking,
    {
      _id: booking,
      status: { $in: ['Pending', 'Confirmed'] },
      allocated: { $ne: true },
    },
    s,
  );
async function disrupt(d, title, event, s, req) {
  const row = await create(Disruption, { ...d, recordedBy: req.user._id }, s);
  await emit('schedule.disrupted', row, { session: s, actor: req.user._id });
  await notifyHolders(
    permission,
    title,
    `${indiaTime(d.startAt)} to ${indiaTime(d.endAt)} · ${d.reason}`,
    {
      session: s,
      except: req.user._id,
      event,
      path: '/automation?tab=disruptions',
    },
  );
  return row;
}
/** What dispatchers can do around automation. Each one is audited like any other step. */
export const automationCommands = {
  absence: {
    permission,
    schema: form({ employee: id, startAt: date, endAt: date, reason: label }),
    async run(d, s, req) {
      const person = await one(
        M.Employee,
        { _id: d.employee, jobTitle: 'Operator', deletedAt: null },
        s,
      );
      return disrupt(
        { kind: 'Absence', ...d, ...period(d) },
        `Operator unavailable: ${person.name}`,
        'manager.operator',
        s,
        req,
      );
    },
  },
  rain: {
    permission,
    schema: form({
      village: id.optional(),
      startAt: date,
      endAt: date,
      reason: label,
    }),
    async run(d, s, req) {
      const village =
        d.village &&
        (await one(M.Village, { _id: d.village, deletedAt: null }, s));
      return disrupt(
        { kind: 'Rain', ...d, ...period(d) },
        `Field work stopped for rain: ${village ? village.name : 'whole area'}`,
        'manager.reschedule',
        s,
        req,
      );
    },
  },
  endDisruption: {
    permission,
    schema: form({ disruption: id }),
    async run(d, s, req) {
      const row = await one(
        Disruption,
        { _id: d.disruption, status: 'Active' },
        s,
      );
      row.status = 'Ended';
      row.endedBy = req.user._id;
      row.endedAt = new Date();
      await row.save({ session: s });
      await emit('resources.freed', row, { session: s, actor: req.user._id });
      return row;
    },
  },
  /** Hands a request to automation, again or for the first time. */
  requeueBooking: {
    permission,
    schema: form({ booking: id }),
    async run(d, s, req) {
      const b = await waiting(d.booking, s);
      b.set('queue.state', 'Queued');
      b.set('queue.code', undefined);
      b.set('queue.reason', undefined);
      b.set('queue.attempts', 0);
      b.set('queue.since', new Date());
      await b.save({ session: s });
      await emit('booking.requested', b, { session: s, actor: req.user._id });
      return b;
    },
  },
  /** The only way past the order of arrival: a manager, with a reason, on record. */
  prioritizeBooking: {
    permission,
    schema: form({ booking: id, reason: label }),
    async run(d, s, req) {
      const b = await waiting(d.booking, s);
      assert(
        ['Queued', 'Waiting'].includes(b.queue?.state),
        409,
        'This booking is not in the automatic queue.',
      );
      b.set('queue.expeditedAt', new Date());
      b.history.push({
        action: 'prioritize',
        reason: d.reason,
        actor: req.user._id,
        at: new Date(),
        previousStart: b.startAt,
        previousEnd: b.endAt,
      });
      await b.save({ session: s });
      await recordRun(
        {
          workflow: 'Allocation',
          trigger: 'Manager',
          entity: about(b),
          decision: 'Moved to the front of the queue',
          reason: d.reason,
          status: 'Succeeded',
          actor: req.user._id,
        },
        s,
      );
      await emit('booking.requested', b, { session: s, actor: req.user._id });
      return b;
    },
  },
  /** Another machine or operator for reserved work, in one step. */
  reassign: {
    permission,
    schema: form({
      booking: id,
      equipment: id,
      implement: id.optional(),
      employee: id,
      reason: label,
    }),
    async run(d, s, req) {
      const current = await one(
        M.MachineAssignment,
        { booking: d.booking, status: 'Assigned' },
        s,
      );
      return rearrange(
        d.booking,
        {
          machines: [d.equipment, ...(d.implement ? [d.implement] : [])],
          employee: d.employee,
          travelMinutes: current.travelMinutes,
        },
        { reason: d.reason, trigger: 'Dispatcher', actor: req.user._id },
        s,
      );
    },
  },
  /** A new time for reserved work; the resources are chosen for that time. */
  moveBooking: {
    permission,
    schema: form({ booking: id, startAt: date, endAt: date, reason: label }),
    async run(d, s, req) {
      const window = { startAt: new Date(d.startAt), endAt: new Date(d.endAt) };
      assert(
        window.startAt > new Date() && window.endAt > window.startAt,
        422,
        'Select a future time window.',
      );
      const b = await one(
        M.Booking,
        { _id: d.booking, status: 'Confirmed', allocated: true },
        s,
      );
      const settings = await getSettings(s);
      const examined = await examine({ ...b.toObject(), ...window }, settings);
      assert(!examined.issue, 409, examined.issue?.reason);
      const held = await M.MachineAssignment.find({
        booking: b._id,
        status: 'Assigned',
      }).session(s);
      const job = await M.Job.findOne({
        booking: b._id,
        status: 'Scheduled',
      }).session(s);
      const need = {
        ...examined.need,
        prefer: [...held.map((h) => h.equipment), job?.employee].map(String),
      };
      const pool = await loadPool(
        { ...need, from: window.startAt, to: window.endAt, ignore: b._id },
        s,
      );
      const found = choose(need, window, pool, settings.allocation);
      assert(found.ok, 409, found.reason);
      return rearrange(
        b._id,
        {
          ...window,
          machines: found.chosen.machines.map((m) => m._id),
          employee: found.chosen.operator?._id,
          travelMinutes: found.travelMinutes,
        },
        { reason: d.reason, trigger: 'Dispatcher', actor: req.user._id },
        s,
      );
    },
  },
  decideProposal: {
    permission,
    schema: form({
      proposal: id,
      decision: z.enum(['Accept', 'Reject']),
      note: label.optional(),
    }),
    async run(d, s, req) {
      const p = await one(
        RescheduleProposal,
        { _id: d.proposal, status: 'Open' },
        s,
      );
      const accepted = d.decision === 'Accept';
      if (accepted) {
        const b = await one(M.Booking, { _id: p.booking }, s);
        assert(
          +b.startAt === +p.currentStart,
          409,
          'The booking changed after this was proposed.',
        );
        const settings = await getSettings(s);
        const examined = await examine(
          { ...b.toObject(), startAt: p.startAt, endAt: p.endAt },
          settings,
        );
        assert(!examined.issue, 409, examined.issue?.reason);
        const plan = {
          machines: p.machines,
          employee: p.employee,
          travelMinutes: p.travelMinutes,
          startAt: p.startAt,
          endAt: p.endAt,
        };
        await rearrange(
          b._id,
          plan,
          {
            reason: p.reason,
            trigger: p.cause,
            actor: req.user._id,
            proposal: p._id,
            check: confirmPlan(examined.need, plan, b, settings, s),
          },
          s,
        );
      }
      p.status = accepted ? 'Accepted' : 'Rejected';
      p.decidedBy = req.user._id;
      p.decidedAt = new Date();
      p.decisionNote = d.note;
      return p.save({ session: s });
    },
  },
};
