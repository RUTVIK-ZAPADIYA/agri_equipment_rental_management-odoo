import { z } from 'zod';
import * as M from '../../models/index.js';
import { id, label, form, one, create, amount } from './shared.js';
import { assert } from '../../utils/errors.js';
import { windowFor, overlaps } from './availability.js';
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
    async run(d, s) {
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
            status: { $ne: 'Completed' },
          }).session(s)),
          409,
          'Finish this employee’s repairs first.',
        );
      }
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
    async run(d, s) {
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
    }),
    async run(d, s) {
      const b = await one(
        M.Booking,
        { _id: d.booking, status: 'Confirmed', allocated: { $ne: true } },
        s,
      );
      assert(b.endAt > new Date(), 409, 'Booking window has ended.');
      const service = await one(M.RentalService, { _id: b.service }, s);
      const { startAt, endAt } = windowFor(b, d.travelMinutes);
      const overlap = overlaps({ startAt, endAt });
      const ids = [d.equipment, ...(d.implement ? [d.implement] : [])];
      assert(
        new Set(ids).size === ids.length,
        422,
        'Choose distinct equipment.',
      );
      // Write shared resource documents before reading intervals to serialize competing allocations.
      for (const equipment of [...ids].sort()) {
        const machine = await M.Equipment.findOneAndUpdate(
          {
            _id: equipment,
            deletedAt: null,
            status: { $in: ['Available', 'Reserved', 'In Use'] },
          },
          { $inc: { scheduleVersion: 1 } },
          { session: s, returnDocument: 'after' },
        );
        assert(
          machine &&
            (!service.categories.length ||
              service.categories.some((c) => c.equals(machine.category))),
          409,
          'Equipment is unavailable or incompatible with the service.',
        );
        assert(
          !(await M.MachineAssignment.exists({ equipment, ...overlap }).session(
            s,
          )),
          409,
          'Machine or travel time overlaps another allocation.',
        );
      }
      const operator = await M.Employee.findOneAndUpdate(
        {
          _id: d.employee,
          active: true,
          deletedAt: null,
          jobTitle: 'Operator',
        },
        { $inc: { scheduleVersion: 1 } },
        { session: s },
      );
      assert(operator, 409, 'Select an active operator.');
      assert(
        !(await M.OperatorAssignment.exists({
          employee: d.employee,
          ...overlap,
        }).session(s)),
        409,
        'Operator or travel time overlaps another allocation.',
      );
      for (const equipment of ids)
        await create(
          M.MachineAssignment,
          {
            equipment,
            booking: b._id,
            startAt,
            endAt,
            travelMinutes: d.travelMinutes,
          },
          s,
        );
      await create(
        M.OperatorAssignment,
        {
          employee: operator._id,
          booking: b._id,
          startAt,
          endAt,
          status: 'Assigned',
        },
        s,
      );
      await create(
        M.Job,
        {
          booking: b._id,
          field: b.field,
          equipment: d.equipment,
          employee: operator._id,
        },
        s,
      );
      if (operator.user)
        await create(
          M.Notification,
          {
            user: operator.user,
            title: 'New job assignment',
            message:
              b.number +
              ' · ' +
              b.startAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) +
              ' IST',
          },
          s,
        );
      b.allocated = true;
      await b.save({ session: s });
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
      await releaseAssignments(b, s);
      await M.Job.updateOne(
        { booking: b._id, status: 'Scheduled' },
        { $set: { status: 'Cancelled' } },
        { session: s },
      );
      b.allocated = false;
      b.history.push({
        action: 'release',
        reason: d.reason,
        actor: req.user._id,
        at: new Date(),
        previousStart: b.startAt,
        previousEnd: b.endAt,
      });
      await b.save({ session: s });
      return b;
    },
  },
};
export async function releaseAssignments(b, s) {
  await M.MachineAssignment.updateMany(
    { booking: b._id, status: 'Assigned' },
    { $set: { status: 'Released' } },
    { session: s },
  );
  await M.OperatorAssignment.updateMany(
    { booking: b._id, status: 'Assigned' },
    { $set: { status: 'Released' } },
    { session: s },
  );
}
