import { z } from 'zod';
import * as M from '../../models/index.js';
import {
  amount,
  id,
  label,
  form,
  create,
  one,
  date,
  reading,
} from './shared.js';
import { assert } from '../../utils/errors.js';
const permission = 'maintenance:work';
async function start(record, s) {
  const machine = await one(
    M.Equipment,
    {
      _id: record.equipment,
      deletedAt: null,
      status: { $in: ['Available', 'Out of Service', 'Reserved'] },
    },
    s,
  );
  assert(
    !(await M.MachineAssignment.exists({
      equipment: machine._id,
      status: 'Assigned',
    }).session(s)),
    409,
    'Release scheduled equipment before service.',
  );
  machine.status = 'Under Maintenance';
  await machine.save({ session: s });
  record.startedAt = new Date();
  record.status = 'In Progress';
  return record.save({ session: s });
}
export const maintenanceCommands = {
  maintenance: {
    permission: 'dispatch:write',
    schema: form({
      equipment: id,
      mechanic: id,
      description: label,
      kind: z.enum(['Preventive', 'Breakdown']),
      dueAt: date.optional(),
      dueHours: reading.optional(),
    }),
    async run(d, s) {
      await one(M.Equipment, { _id: d.equipment, deletedAt: null }, s);
      const mechanic = await one(
        M.Employee,
        {
          _id: d.mechanic,
          active: true,
          jobTitle: 'Mechanic',
          deletedAt: null,
        },
        s,
      );
      assert(
        d.kind === 'Breakdown' || d.dueAt || d.dueHours !== undefined,
        422,
        'Choose a service date or engine hours.',
      );
      const row = await create(M.MaintenanceRecord, d, s);
      if (mechanic.user)
        await create(
          M.Notification,
          {
            user: mechanic.user,
            title: 'Service assigned',
            message: d.kind + ' · ' + d.description,
          },
          s,
        );
      return d.kind === 'Breakdown' ? start(row, s) : row;
    },
  },
  beginRepair: {
    permission,
    schema: form({ record: id }),
    async run(d, s, req) {
      return start(await assigned(d, s, req, 'Planned'), s);
    },
  },
  finishRepair: {
    permission,
    schema: form({ record: id, costPaise: amount, work: label }),
    async run(d, s, req) {
      const record = await assigned(d, s, req, 'In Progress');
      const machine = await one(
        M.Equipment,
        { _id: record.equipment, status: 'Under Maintenance', deletedAt: null },
        s,
      );
      machine.status = 'Available';
      await machine.save({ session: s });
      record.completedAt = new Date();
      record.status = 'Completed';
      record.costPaise = d.costPaise;
      record.work = d.work;
      record.downtimeMinutes = Math.ceil(
        (record.completedAt - record.startedAt) / 60000,
      );
      return record.save({ session: s });
    },
  },
};
export async function mechanicScope(req) {
  if (req.user.role !== 'Mechanic') return {};
  const employee = await M.Employee.findOne({
    user: req.user._id,
    jobTitle: 'Mechanic',
    active: true,
    deletedAt: null,
  });
  return employee ? { mechanic: employee._id } : { _id: null };
}
async function assigned(d, s, req, status) {
  return one(
    M.MaintenanceRecord,
    { _id: d.record, status, ...(await mechanicScope(req)) },
    s,
  );
}
export async function dueScope(req) {
  const rows = await M.MaintenanceRecord.aggregate([
    { $match: { status: 'Planned', ...(await mechanicScope(req)) } },
    {
      $lookup: {
        from: M.Equipment.collection.name,
        localField: 'equipment',
        foreignField: '_id',
        as: 'machine',
      },
    },
    { $unwind: '$machine' },
    {
      $match: {
        $or: [
          { dueAt: { $lte: new Date() } },
          {
            dueHours: { $exists: true },
            $expr: { $gte: ['$machine.engineHours', '$dueHours'] },
          },
        ],
      },
    },
    { $project: { _id: 1 } },
  ]);
  return { _id: { $in: rows.map((r) => r._id) } };
}
