import { z } from 'zod';
import * as M from '../../models/index.js';
import { id, label, form, one, create, amount } from './shared.js';
import { assert } from '../../utils/errors.js';
import { releaseAssignments, reserve } from './reservations.js';
import { emit } from '../automation/eventDispatcher.js';
import { allows } from '../../config/permissions.js';
import { indiaTime, notify, notifyHolders } from '../../services/notify.js';
export const scheduleCommands = {
  updateEmployee: {
    permission: 'dispatch:write',
    schema: form({
      employee: id,
      name: label,
      phone: z.string().regex(/^[+\d ()-]{7,20}$/),
      user: id.optional(),
      state: z.enum(['Active', 'Inactive']),
    }),
    async run(d, s, req) {
      const person = await one(
        M.Employee,
        { _id: d.employee, deletedAt: null },
        s,
      );
      if (d.user)
        await one(
          M.User,
          { _id: d.user, role: person.jobTitle, active: true, deletedAt: null },
          s,
        );
      if (
        d.state === 'Inactive' ||
        (d.user && String(person.user) !== d.user)
      ) {
        assert(
          !(await M.OperatorAssignment.exists({
            employee: person._id,
            status: 'Assigned',
          }).session(s)),
          409,
          'Release this employee’s assignments first.',
        );
        assert(
          !(await M.MaintenanceRecord.exists({
            mechanic: person._id,
            status: { $nin: ['Completed', 'Dismissed'] },
          }).session(s)),
          409,
          'Finish this employee’s repairs first.',
        );
      }
      if (d.state === 'Inactive' && person.active)
        await notifyHolders(
          'dispatch:write',
          `${person.jobTitle || 'Employee'} unavailable`,
          `${person.name} was marked inactive.`,
          { session: s, except: req.user._id },
        );
      req.change = {
        before: {
          name: person.name,
          phone: person.phone,
          active: person.active,
        },
        after: { name: d.name, phone: d.phone, active: d.state === 'Active' },
      };
      person.name = d.name;
      person.phone = d.phone;
      person.active = d.state === 'Active';
      if (d.user) person.user = d.user;
      return person.save({ session: s });
    },
  },
  employee: {
    permission: 'dispatch:write',
    schema: form({
      name: label,
      phone: z.string().regex(/^[+\d ()-]{7,20}$/),
      jobTitle: z.enum(['Operator', 'Mechanic', 'Staff']),
      user: id.optional(),
      hourlyRatePaise: amount.optional(),
    }),
    async run(d, s, req) {
      assert(
        d.hourlyRatePaise === undefined || allows(req.user, 'accounts:write'),
        403,
        'Only someone who handles payroll can set a pay rate.',
      );
      if (d.user)
        await one(
          M.User,
          { _id: d.user, role: d.jobTitle, active: true, deletedAt: null },
          s,
        );
      return create(M.Employee, d, s);
    },
  },
  allocate: {
    permission: 'dispatch:write',
    schema: form({
      booking: id,
      equipment: id,
      implement: id.optional(),
      employee: id,
      travelMinutes: z.number().int().min(0).max(1440),
      requiresVerification: z.boolean().optional(),
      photosRequired: z.boolean().optional(),
      instructions: label.optional(),
    }),
    async run(d, s) {
      const b = await one(
        M.Booking,
        { _id: d.booking, status: 'Confirmed', allocated: { $ne: true } },
        s,
      );
      assert(b.endAt > new Date(), 409, 'Booking window has ended.');
      await reserve(
        b,
        {
          machines: [d.equipment, ...(d.implement ? [d.implement] : [])],
          employee: d.employee,
          travelMinutes: d.travelMinutes,
          requiresVerification: d.requiresVerification,
          photosRequired: d.photosRequired,
          instructions: d.instructions,
        },
        s,
      );
      return b;
    },
  },
  release: {
    permission: 'dispatch:write',
    schema: form({ booking: id, reason: label }),
    async run(d, s, req) {
      const b = await one(
        M.Booking,
        { _id: d.booking, status: 'Confirmed', allocated: true },
        s,
      );
      await releaseAssignments(b, s, 'Cancelled', d.reason);
      const job = await M.Job.findOneAndUpdate(
        { booking: b._id, status: 'Scheduled' },
        { $set: { status: 'Cancelled' }, $inc: { revision: 1 } },
        { session: s },
      ).populate('employee', 'user');
      if (job?.employee?.user)
        await notify(
          [job.employee.user],
          'Job cancelled',
          `${b.number} · ${indiaTime(b.startAt)} · ${d.reason}`,
          { session: s, event: 'duty.cancelled', record: b },
        );
      b.allocated = false;
      // Whoever released it decides what happens next.
      if (b.queue?.state) {
        b.set('queue.state', 'Manual');
        b.set('queue.reason', d.reason);
      }
      b.history.push({
        action: 'release',
        reason: d.reason,
        actor: req.user._id,
        at: new Date(),
        previousStart: b.startAt,
        previousEnd: b.endAt,
      });
      await b.save({ session: s });
      await emit('resources.freed', b, { session: s, actor: req.user._id });
      return b;
    },
  },
};
