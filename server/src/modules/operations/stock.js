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
import { holders, notify, notifyHolders } from '../../services/notify.js';
import { mechanicScope } from './maintenance.js';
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
      // Once, when the level is crossed; the attention list keeps showing it.
      if (
        !purchase &&
        balance <= part.reorderLevel &&
        balance + d.quantity > part.reorderLevel
      )
        await notify(
          [req.user._id, ...(await holders('stock:write', s))],
          'Reorder ' + part.sku,
          part.name + ' · ' + balance + ' left in stock.',
          {
            session: s,
            event: 'parts.low',
            record: part,
            path: '/inventory?tab=lowStock',
          },
        );
      return create(
        M.InventoryTransaction,
        { ...d, unitCostPaise: cost, performedBy: req.user._id },
        s,
      );
    },
  },
  requestPart: {
    permission: 'parts:request',
    schema: form({
      record: id,
      part: id,
      quantity: count.positive(),
      note: label.optional(),
    }),
    async run(d, s, req) {
      const record = await one(
        M.MaintenanceRecord,
        {
          _id: d.record,
          status: { $in: ['Planned', 'In Progress'] },
          ...(await mechanicScope(req)),
        },
        s,
      );
      const part = await one(M.SparePart, { _id: d.part, deletedAt: null }, s);
      const request = await create(
        M.PartRequest,
        {
          part: part._id,
          quantity: d.quantity,
          note: d.note,
          maintenance: record._id,
          equipment: record.equipment,
          requestedBy: req.user._id,
        },
        s,
      );
      await notifyHolders(
        'stock:write',
        'Spare part requested',
        `${d.quantity} × ${part.name} · ${part.stock} in stock`,
        {
          session: s,
          except: req.user._id,
          event: 'parts.requested',
          record: part,
          path: '/inventory?tab=partRequests&status=Requested',
        },
      );
      return request;
    },
  },
  issuePart: {
    permission,
    schema: form({ request: id }),
    async run(d, s, req) {
      const request = await one(
        M.PartRequest,
        { _id: d.request, status: 'Requested' },
        s,
      );
      // The same stock movement as manual usage, tied to the repair that needs it.
      const movement = await stockCommands.stock.run(
        {
          part: request.part,
          type: 'Consumption',
          quantity: request.quantity,
          equipment: request.equipment,
        },
        s,
        req,
      );
      movement.maintenance = request.maintenance;
      await movement.save({ session: s });
      return decide(request, 'Issued', undefined, s, req);
    },
  },
  rejectPart: {
    permission,
    schema: form({ request: id, reason: label }),
    async run(d, s, req) {
      const request = await one(
        M.PartRequest,
        { _id: d.request, status: 'Requested' },
        s,
      );
      return decide(request, 'Rejected', d.reason, s, req);
    },
  },
};
async function decide(request, status, note, s, req) {
  const part = await M.SparePart.findById(request.part).session(s);
  request.status = status;
  request.decidedBy = req.user._id;
  request.decidedAt = new Date();
  request.decisionNote = note;
  await request.save({ session: s });
  await notify(
    [request.requestedBy],
    `Spare part ${status.toLowerCase()}`,
    `${request.quantity} × ${part.name}${note ? ' · ' + note : ''}`,
    { session: s, event: 'parts.issued', record: part, path: '/maintenance' },
  );
  return request;
}
