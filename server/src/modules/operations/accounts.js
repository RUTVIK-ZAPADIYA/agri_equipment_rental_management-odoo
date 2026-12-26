import { z } from 'zod';
import mongoose from 'mongoose';
import * as M from '../../models/index.js';
import { amount, id, label, form, create, one, safeMoney } from './shared.js';
import { assert } from '../../utils/errors.js';
const reference = (ref) => ({
  type: mongoose.Schema.Types.ObjectId,
  ref,
  required: true,
});
const attendance = new mongoose.Schema(
  {
    employee: reference('Employee'),
    day: { type: String, required: true },
    minutes: { type: Number, required: true, min: 0, max: 1440 },
    wagesPaise: { type: Number, min: 0, validate: Number.isSafeInteger },
    recordedBy: reference('User'),
    paidAt: Date,
  },
  { timestamps: true, strict: 'throw' },
);
attendance.index({ employee: 1, day: 1 }, { unique: true });
export const Attendance = mongoose.model('Attendance', attendance);
const permission = 'accounts:write',
  method = z.enum(['Cash', 'UPI', 'Bank Transfer']);
export const accountsCommands = {
  attendance: {
    permission,
    schema: form({
      employee: id,
      day: z.iso.date(),
      minutes: z.number().int().min(0).max(1440),
    }),
    async run(d, s, req) {
      const person = await one(
        M.Employee,
        { _id: d.employee, active: true, deletedAt: null },
        s,
      );
      assert(
        d.day <= new Date(Date.now() + 19800000).toISOString().slice(0, 10),
        422,
        'Attendance cannot be entered in advance.',
      );
      assert(
        person.hourlyRatePaise != null,
        422,
        'Set an hourly rate on the employee first.',
      );
      const wagesPaise = safeMoney(
        Math.round((person.hourlyRatePaise * d.minutes) / 60),
      );
      return create(
        Attendance,
        { ...d, wagesPaise, recordedBy: req.user._id },
        s,
      );
    },
  },
  salary: {
    permission,
    schema: form({ attendance: id, method }),
    async run(d, s, req) {
      const row = await one(
        Attendance,
        { _id: d.attendance, paidAt: null, wagesPaise: { $gt: 0 } },
        s,
      );
      row.paidAt = new Date();
      await row.save({ session: s });
      return create(
        M.Expense,
        {
          category: 'Wages',
          employee: row.employee,
          method: d.method,
          description: 'Attendance ' + row.day,
          amountPaise: row.wagesPaise,
          recordedBy: req.user._id,
          attendance: row._id,
        },
        s,
      );
    },
  },
  expense: {
    permission,
    schema: form({
      description: label,
      amountPaise: amount.positive(),
      category: z.enum(['Tractor EMI', 'Other', 'Machine expense', 'Subsidy']),
      equipment: id.optional(),
      method,
      idempotencyKey: z.uuid(),
    }),
    async run(d, s, req) {
      assert(
        d.equipment || !['Tractor EMI', 'Machine expense'].includes(d.category),
        422,
        'Select the associated equipment.',
      );
      if (d.equipment)
        await one(M.Equipment, { _id: d.equipment, deletedAt: null }, s);
      return create(M.Expense, { ...d, recordedBy: req.user._id }, s);
    },
  },
  wageRate: {
    permission,
    schema: form({ employee: id, hourlyRatePaise: amount }),
    async run(d, s) {
      const person = await one(
        M.Employee,
        { _id: d.employee, active: true, deletedAt: null },
        s,
      );
      person.hourlyRatePaise = d.hourlyRatePaise;
      return person.save({ session: s });
    },
  },
};
export async function summary(range = {}) {
  const sum = async (model, filter, expression) => {
    const [row] = await model.aggregate([
      { $match: filter },
      { $group: { _id: null, total: { $sum: expression } } },
    ]);
    return row?.total || 0;
  };
  const during = (key) => (Object.keys(range).length ? { [key]: range } : {});
  const [
    fuelPaise,
    repairPaise,
    stockPurchasesPaise,
    otherExpensesPaise,
    subsidyPaise,
    receiptsPaise,
    invoicedPaise,
    cashPaise,
    upiPaise,
    onlinePaise,
    heldPaise,
    toolsOut,
    toolsLate,
  ] = await Promise.all([
    sum(M.FuelRecord, during('date'), '$costPaise'),
    sum(
      M.MaintenanceRecord,
      { ...during('completedAt'), status: 'Completed' },
      '$costPaise',
    ),
    sum(
      M.InventoryTransaction,
      { ...during('createdAt'), type: 'Purchase' },
      { $multiply: ['$quantity', '$unitCostPaise'] },
    ),
    sum(
      M.Expense,
      { ...during('date'), category: { $ne: 'Subsidy' } },
      '$amountPaise',
    ),
    sum(M.Expense, { ...during('date'), category: 'Subsidy' }, '$amountPaise'),
    sum(M.Payment, during('paidAt'), '$amountPaise'),
    sum(
      M.Invoice,
      { ...during('issuedAt'), status: { $nin: ['Draft', 'Void'] } },
      '$totalPaise',
    ),
    sum(M.Payment, { ...during('paidAt'), method: 'Cash' }, '$amountPaise'),
    sum(M.Payment, { ...during('paidAt'), method: 'UPI' }, '$amountPaise'),
    sum(M.Payment, { ...during('paidAt'), method: 'Online' }, '$amountPaise'),
    sum(M.Deposit, { status: 'Held' }, '$amountPaise'),
    M.Deposit.countDocuments({ status: 'Held' }),
    M.Deposit.countDocuments({ status: 'Held', dueAt: { $lt: new Date() } }),
  ]);
  const expensesPaise = safeMoney(
    fuelPaise + repairPaise + stockPurchasesPaise + otherExpensesPaise,
  );
  return {
    invoicedPaise,
    receiptsPaise,
    cashPaise,
    upiPaise,
    subsidyPaise,
    fuelPaise,
    repairPaise,
    stockPurchasesPaise,
    otherExpensesPaise,
    expensesPaise,
    onlinePaise,
    heldPaise,
    toolsOut,
    toolsLate,
  };
}
