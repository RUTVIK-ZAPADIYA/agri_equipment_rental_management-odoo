import { z } from 'zod';
import * as M from '../../models/index.js';
import {
  amount,
  id,
  label,
  form,
  create,
  one,
  positive,
  reading,
  safeMoney,
} from './shared.js';
import { assert } from '../../utils/errors.js';
const permission = 'stock:write';
const count = z.number().int().min(0).max(1e7);
export const stockCommands = {
  fuel: {
    permission,
    schema: form({
      equipment: id,
      employee: id,
      job: id.optional(),
      litres: positive,
      costPaise: amount.positive(),
      engineHours: reading,
    }),
    async run(d, s, req) {
      await one(M.Equipment, { _id: d.equipment, deletedAt: null }, s);
      await one(
        M.Employee,
        {
          _id: d.employee,
          jobTitle: 'Operator',
          active: true,
          deletedAt: null,
        },
        s,
      );
      if (d.job)
        await one(
          M.Job,
          {
            _id: d.job,
            equipment: d.equipment,
            employee: d.employee,
            status: { $ne: 'Cancelled' },
          },
          s,
        );
      return create(M.FuelRecord, { ...d, recordedBy: req.user._id }, s);
    },
  },
  part: {
    permission,
    schema: form({
      sku: label,
      name: label,
      reorderLevel: count,
      unitCostPaise: amount,
    }),
    async run(d, s) {
      return create(M.SparePart, { ...d, sku: d.sku.toUpperCase() }, s);
    },
  },
  stock: {
    permission,
    schema: form({
      part: id,
      type: z.enum(['Purchase', 'Consumption']),
      quantity: count.positive(),
      unitCostPaise: amount.optional(),
      equipment: id.optional(),
    }),
    async run(d, s, req) {
      const purchase = d.type === 'Purchase';
      assert(
        purchase
          ? d.unitCostPaise !== undefined && !d.equipment
          : d.equipment && d.unitCostPaise === undefined,
        422,
        'Purchases require a unit price. Usage requires an equipment record.',
      );
      if (!purchase)
        await one(M.Equipment, { _id: d.equipment, deletedAt: null }, s);
      const part = await one(M.SparePart, { _id: d.part, deletedAt: null }, s);
      const balance = part.stock + (purchase ? d.quantity : -d.quantity);
      assert(
        Number.isSafeInteger(balance) && balance >= 0,
        409,
        'Insufficient stock or unsupported quantity.',
      );
      const cost = purchase ? d.unitCostPaise : part.unitCostPaise;
      safeMoney(cost * d.quantity);
      if (purchase)
        part.unitCostPaise = Math.round(
          safeMoney(part.stock * part.unitCostPaise + d.quantity * cost) /
            balance,
        );
      part.stock = balance;
      await part.save({ session: s });
      if (!purchase && balance <= part.reorderLevel)
        await create(
          M.Notification,
          {
            user: req.user._id,
            title: 'Reorder ' + part.sku,
            message: part.name + ' · ' + balance + ' left in stock.',
          },
          s,
        );
      return create(
        M.InventoryTransaction,
        { ...d, unitCostPaise: cost, performedBy: req.user._id },
        s,
      );
    },
  },
};
