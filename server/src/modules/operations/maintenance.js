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
import { allows } from '../../config/permissions.js';
import { notify, notifyHolders } from '../../services/notify.js';
import { emit } from '../automation/eventDispatcher.js';
import { active, getSettings } from '../automation/settings.js';
import { closedAccounts } from './availability.js';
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
  const planned = await M.MachineAssignment.exists({
    equipment: machine._id,
    status: 'Assigned',
  }).session(s);
  if (planned) {
    // A broken machine cannot wait for its calendar: automation moves the work.
    const settings = await getSettings(s);
    assert(
      record.kind === 'Breakdown' &&
        active(settings) &&
        settings.rescheduling.enabled,
      409,
      'Release scheduled equipment before service.',
    );
    await emit('machine.unavailable', machine, { session: s });
  }
  machine.status = 'Under Maintenance';
  await machine.save({ session: s });
  record.startedAt = new Date();
  record.status = 'In Progress';
  return record.save({ session: s });
}
/** The repair is finished and the machine goes back to work. */
async function complete(record, s) {
  const machine = await one(
    M.Equipment,
    { _id: record.equipment, status: 'Under Maintenance', deletedAt: null },
    s,
  );
  machine.status = 'Available';
  await machine.save({ session: s });
  record.completedAt = new Date();
  record.completedHours = machine.engineHours;
  record.status = 'Completed';
  record.downtimeMinutes = Math.ceil(
    (record.completedAt - record.startedAt) / 60000,
  );
  await record.save({ session: s });
  // The machine is back, so requests waiting for one are looked at again.
  await emit('resources.freed', machine, { session: s });
  return record;
}
const activeMechanic = async (mechanic, s) =>
  one(
    M.Employee,
    {
      _id: mechanic,
      active: true,
      jobTitle: 'Mechanic',
      deletedAt: null,
      user: { $nin: await closedAccounts(s) },
    },
    s,
  );
async function tellMechanic(
  record,
  title,
  message,
  s,
  event = 'repair.assigned',
) {
  if (!record.mechanic) return;
  const mechanic = await M.Employee.findById(record.mechanic).session(s);
  await notify([mechanic?.user], title, message, {
    session: s,
    event,
    record: await M.Equipment.findById(record.equipment).session(s),
    path: '/maintenance',
  });
}
async function addActivity(record, kind, d, s, req) {
  if (d.engineHours !== undefined) {
    const machine = await one(M.Equipment, { _id: record.equipment }, s);
    assert(
      d.engineHours >= machine.engineHours,
      422,
      `Engine hours cannot be below the last reading of ${machine.engineHours} h.`,
    );
    machine.engineHours = d.engineHours;
    await machine.save({ session: s });
  }
  record.activity.push({
    kind,
    note: d.note,
    engineHours: d.engineHours,
    by: req.user._id,
    at: new Date(),
  });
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
      requiresApproval: z.boolean().optional(),
    }),
    async run(d, s) {
      await one(M.Equipment, { _id: d.equipment, deletedAt: null }, s);
      await activeMechanic(d.mechanic, s);
      assert(
        d.kind === 'Breakdown' || d.dueAt || d.dueHours !== undefined,
        422,
        'Choose a service date or engine hours.',
      );
      const row = await create(M.MaintenanceRecord, d, s);
      await tellMechanic(
        row,
        'Service assigned',
        d.kind + ' · ' + d.description,
        s,
      );
      return d.kind === 'Breakdown' ? start(row, s) : row;
    },
  },
  reportBreakdown: {
    permission: 'maintenance:report',
    schema: form({
      equipment: id.optional(),
      job: id.optional(),
      description: label,
      machineDown: z.boolean().default(false),
    }),
    async run(d, s, req) {
      let equipment = d.equipment;
      if (!allows(req.user, 'equipment:read') || d.job) {
        // Field operators report the machine of a job that is assigned to them.
        const own = await M.Employee.findOne({
          user: req.user._id,
          active: true,
          deletedAt: null,
        }).session(s);
        const job = await M.Job.findOne({
          _id: d.job || null,
          status: { $in: ['Scheduled', 'In Progress'] },
          ...(allows(req.user, 'dispatch:write')
            ? {}
            : { employee: own?._id || null }),
        }).session(s);
        assert(job, 404, 'Choose one of your open jobs.');
        equipment = job.equipment;
      }
      assert(equipment, 422, 'Select the machine.');
      const machine = await one(
        M.Equipment,
        { _id: equipment, deletedAt: null },
        s,
      );
      // A machine that is out on a job is taken out of service when the job ends.
      if (d.machineDown && ['Available', 'Reserved'].includes(machine.status)) {
        machine.status = 'Out of Service';
        await machine.save({ session: s });
      }
      const row = await create(
        M.MaintenanceRecord,
        {
          equipment: machine._id,
          job: d.job,
          kind: 'Breakdown',
          status: 'Reported',
          description: d.description,
          machineDown: d.machineDown,
          reportedBy: req.user._id,
          requiresApproval: true,
        },
        s,
      );
      const text = `${machine.code} · ${machine.name} · ${d.description}`;
      const mechanics = await M.Employee.find({
        jobTitle: 'Mechanic',
        active: true,
        deletedAt: null,
        user: { $ne: req.user._id },
      }).session(s);
      await notify(
        mechanics.map((m) => m.user),
        'New breakdown report',
        text,
        {
          session: s,
          event: 'repair.reported',
          record: machine,
          path: '/maintenance?status=Reported',
        },
      );
      await notifyHolders(
        'dispatch:write',
        d.machineDown
          ? 'Breakdown: machine unavailable'
          : 'New breakdown report',
        text,
        {
          session: s,
          except: req.user._id,
          event: 'manager.breakdown',
          record: machine,
          path: '/maintenance?status=Reported',
        },
      );
      if (d.machineDown)
        await emit('machine.unavailable', machine, {
          session: s,
          actor: req.user._id,
        });
      return row;
    },
  },
  assignRepair: {
    permission: 'dispatch:write',
    schema: form({ record: id, mechanic: id }),
    async run(d, s) {
      const record = await one(
        M.MaintenanceRecord,
        { _id: d.record, status: { $in: ['Reported', 'Planned'] } },
        s,
      );
      const mechanic = await activeMechanic(d.mechanic, s);
      record.mechanic = mechanic._id;
      record.status = 'Planned';
      record.acceptedAt = undefined;
      await record.save({ session: s });
      await tellMechanic(
        record,
        'Service assigned',
        `${record.kind} · ${record.description}`,
        s,
      );
      return record;
    },
  },
  acceptRepair: {
    permission,
    schema: form({ record: id }),
    async run(d, s, req) {
      const me = await M.Employee.findOne({
        user: req.user._id,
        jobTitle: 'Mechanic',
        active: true,
        deletedAt: null,
      }).session(s);
      assert(me, 409, 'Your account is not linked to a mechanic record.');
      const record = await one(
        M.MaintenanceRecord,
        {
          _id: d.record,
          acceptedAt: null,
          $or: [
            { status: 'Reported', mechanic: null },
            { status: 'Planned', mechanic: me._id },
          ],
        },
        s,
      );
      record.mechanic = me._id;
      record.status = 'Planned';
      record.acceptedAt = new Date();
      return record.save({ session: s });
    },
  },
  dismissReport: {
    permission: 'maintenance:verify',
    schema: form({ record: id, reason: label }),
    async run(d, s, req) {
      const record = await one(
        M.MaintenanceRecord,
        { _id: d.record, status: 'Reported' },
        s,
      );
      record.status = 'Dismissed';
      record.reviewNote = d.reason;
      await record.save({ session: s });
      if (
        record.machineDown &&
        !(await M.MaintenanceRecord.exists({
          equipment: record.equipment,
          machineDown: true,
          status: { $in: ['Reported', 'Planned'] },
        }).session(s))
      )
        await M.Equipment.updateOne(
          { _id: record.equipment, status: 'Out of Service' },
          { $set: { status: 'Available' } },
          { session: s },
        );
      await emit(
        'resources.freed',
        await M.Equipment.findById(record.equipment).session(s),
        { session: s, actor: req.user._id },
      );
      await notify([record.reportedBy], 'Breakdown report closed', d.reason, {
        session: s,
      });
      return record;
    },
  },
  beginRepair: {
    permission,
    schema: form({ record: id }),
    async run(d, s, req) {
      const record = await assigned(d, s, req, 'Planned');
      record.acceptedAt ??= new Date();
      return start(record, s);
    },
  },
  inspectRepair: {
    permission,
    schema: form({
      record: id,
      note: label,
      engineHours: reading.optional(),
    }),
    async run(d, s, req) {
      return addActivity(
        await assigned(d, s, req, 'In Progress'),
        'Inspection',
        d,
        s,
        req,
      );
    },
  },
  logRepair: {
    permission,
    schema: form({ record: id, note: label }),
    async run(d, s, req) {
      return addActivity(
        await assigned(d, s, req, 'In Progress'),
        'Repair',
        d,
        s,
        req,
      );
    },
  },
  finishRepair: {
    permission,
    schema: form({ record: id, costPaise: amount.optional(), work: label }),
    async run(d, s, req) {
      const record = await assigned(d, s, req, 'In Progress');
      assert(
        !d.costPaise || allows(req.user, 'maintenance:expense'),
        403,
        'You do not have permission to record repair expenses.',
      );
      record.costPaise = d.costPaise ?? 0;
      record.work = d.work;
      record.submittedAt = new Date();
      req.change = {
        before: { status: 'In Progress' },
        after: { work: d.work, costPaise: record.costPaise },
      };
      if (!record.requiresApproval || allows(req.user, 'maintenance:verify')) {
        await complete(record, s);
      } else {
        // The machine stays out of the fleet until a manager accepts the work.
        record.status = 'Awaiting approval';
        await record.save({ session: s });
        const machine = await M.Equipment.findById(record.equipment).session(s);
        await notifyHolders(
          'maintenance:verify',
          'Repair pending approval',
          `${machine.code} · ${machine.name} · ${d.work}`,
          {
            session: s,
            except: req.user._id,
            event: 'manager.verify',
            record: machine,
            path: '/maintenance?status=Awaiting+approval',
          },
        );
      }
      req.change.after.status = record.status;
      return record;
    },
  },
  approveRepair: {
    permission: 'maintenance:verify',
    schema: form({
      record: id,
      decision: z.enum(['Approve', 'Return']),
      note: label.optional(),
    }),
    async run(d, s, req) {
      const record = await one(
        M.MaintenanceRecord,
        { _id: d.record, status: 'Awaiting approval' },
        s,
      );
      record.reviewNote = d.note;
      if (d.decision === 'Return') {
        assert(d.note, 422, 'Explain what still needs to be done.');
        record.status = 'In Progress';
        await record.save({ session: s });
      } else {
        record.approvedBy = req.user._id;
        record.approvedAt = new Date();
        await complete(record, s);
      }
      await tellMechanic(
        record,
        d.decision === 'Return' ? 'Repair returned' : 'Repair approved',
        d.note || record.description,
        s,
      );
      req.change = {
        before: { status: 'Awaiting approval' },
        after: { status: record.status, note: d.note },
      };
      return record;
    },
  },
};
/** Everyone except dispatchers works only on repairs assigned to them. */
export async function mechanicScope(req) {
  if (allows(req.user, 'dispatch:write')) return {};
  const employee = await M.Employee.findOne({
    user: req.user._id,
    jobTitle: 'Mechanic',
    active: true,
    deletedAt: null,
  });
  return employee ? { mechanic: employee._id } : { _id: null };
}
/** Mechanics also see new breakdown reports nobody has taken yet. */
export async function repairScope(req) {
  const own = await mechanicScope(req);
  return own.mechanic
    ? { $or: [own, { status: 'Reported', mechanic: null }] }
    : own;
}
async function assigned(d, s, req, status) {
  return one(
    M.MaintenanceRecord,
    { _id: d.record, status, ...(await mechanicScope(req)) },
    s,
  );
}
export async function dueRecords(match) {
  const rows = await M.MaintenanceRecord.aggregate([
    { $match: { status: 'Planned', ...match } },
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
  return rows.map((r) => r._id);
}
export async function dueScope(req) {
  return { _id: { $in: await dueRecords(await mechanicScope(req)) } };
}
