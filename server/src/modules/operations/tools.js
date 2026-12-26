import { z } from 'zod';
import * as M from '../../models/index.js';
import { amount, id, label, form, create, one } from './shared.js';
import { issueInvoice } from './billing.js';
import { releaseAssignments } from './reservations.js';
import { emit } from '../automation/eventDispatcher.js';
import { assert } from '../../utils/errors.js';
export const toolsCommands = {
  checkout: {
    permission: 'billing:write',
    schema: form({
      booking: id,
      equipment: id,
      amountPaise: amount,
      method: z.enum(['Cash', 'UPI']),
      condition: label,
    }),
    async run(d, s) {
      const b = await one(
        M.Booking,
        {
          _id: d.booking,
          status: 'Confirmed',
          toolHire: true,
        },
        s,
      );
      // Automation may have reserved a tool already; work with a job is not a hire.
      assert(
        !b.allocated ||
          !(await M.Job.exists({
            booking: b._id,
            status: { $ne: 'Cancelled' },
          }).session(s)),
        409,
        'This booking has a field job.',
      );
      if (b.allocated) await releaseAssignments(b, s);
      const service = await one(M.RentalService, { _id: b.service }, s);
      const now = new Date();
      assert(
        b.startAt <= now && b.endAt > now,
        409,
        'Check out during the confirmed time window.',
      );
      const tool = await one(
        M.Equipment,
        { _id: d.equipment, status: 'Available', deletedAt: null },
        s,
      );
      assert(
        !service.categories.length ||
          service.categories.some((c) => c.equals(tool.category)),
        409,
        'Choose equipment for the selected service.',
      );
      assert(
        !(await M.MachineAssignment.exists({
          equipment: tool._id,
          status: 'Assigned',
          startAt: { $lt: b.endAt },
          endAt: { $gt: now },
        }).session(s)),
        409,
        'Tool is reserved.',
      );
      tool.status = 'In Use';
      await tool.save({ session: s });
      await create(
        M.MachineAssignment,
        { booking: b._id, equipment: tool._id, startAt: now, endAt: b.endAt },
        s,
      );
      b.status = 'In Progress';
      b.allocated = true;
      await b.save({ session: s });
      return create(
        M.Deposit,
        { ...d, farmer: b.farmer, dueAt: b.endAt, checkedOutAt: now },
        s,
      );
    },
  },
  returnTool: {
    permission: 'billing:write',
    schema: form({
      deposit: id,
      damagePaise: amount,
      latePaise: amount,
      returnCondition: label,
    }),
    async run(d, s, req) {
      const deposit = await one(
        M.Deposit,
        { _id: d.deposit, status: 'Held' },
        s,
      );
      const b = await one(
        M.Booking,
        { _id: deposit.booking, status: 'In Progress' },
        s,
      );
      const now = new Date();
      assert(
        !d.latePaise || now > deposit.dueAt,
        422,
        'Late charges require an overdue tool.',
      );
      const chargesPaise = d.damagePaise + d.latePaise;
      const deductionPaise = Math.min(chargesPaise, deposit.amountPaise);
      // Started hours count in full. Hires agreed by the day stay by the day.
      const period = b.rateUnit === 'Day' ? 86400000 : 3600000;
      const quantity = Math.max(
        1,
        Math.ceil((now - deposit.checkedOutAt) / period),
      );
      const invoice = await issueInvoice(
        b,
        {
          quantity,
          equipment: deposit.equipment,
          chargesPaise,
          ...(chargesPaise ? { chargesNote: 'Damage or late return' } : {}),
        },
        s,
      );
      if (deductionPaise) {
        await create(
          M.Payment,
          {
            invoice: invoice._id,
            farmer: b.farmer,
            amountPaise: deductionPaise,
            method: 'Deposit',
            idempotencyKey: 'deposit-' + deposit.id,
            receivedBy: req.user._id,
          },
          s,
        );
        invoice.paidPaise = deductionPaise;
        invoice.status =
          invoice.totalPaise === deductionPaise ? 'Paid' : 'Partially Paid';
        await invoice.save({ session: s });
      }
      Object.assign(deposit, {
        returnedAt: now,
        damagePaise: d.damagePaise,
        latePaise: d.latePaise,
        returnCondition: d.returnCondition,
        deductionPaise,
        refundedPaise: deposit.amountPaise - deductionPaise,
        status: deductionPaise ? 'Adjusted' : 'Refunded',
      });
      await M.MachineAssignment.updateOne(
        { booking: b._id, status: 'Assigned' },
        { $set: { status: 'Released' } },
        { session: s },
      );
      await M.Equipment.updateOne(
        { _id: deposit.equipment },
        { $set: { status: d.damagePaise ? 'Out of Service' : 'Available' } },
        { session: s },
      );
      b.status = 'Completed';
      b.allocated = false;
      await b.save({ session: s });
      await emit('resources.freed', b, { session: s, actor: req.user._id });
      return deposit.save({ session: s });
    },
  },
};
