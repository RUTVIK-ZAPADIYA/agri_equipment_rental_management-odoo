import * as M from '../../models/index.js';
import { allows } from '../../config/permissions.js';
import { form, id, one } from '../operations/shared.js';
import { dueRecords, mechanicScope } from '../operations/maintenance.js';
const rows = (query) =>
  query
    .populate('equipment', 'name code engineHours currentLocation status')
    .populate('mechanic', 'name')
    .populate('reportedBy', 'name')
    .populate('activity.by', 'name')
    .lean();
export async function mechanicDashboard(req) {
  const mine = await mechanicScope(req);
  const due = await dueRecords(mine);
  const [reports, assigned, upcoming, overdue, machines, parts, requests] =
    await Promise.all([
      rows(
        M.MaintenanceRecord.find({ status: 'Reported', mechanic: null }).sort({
          machineDown: -1,
          createdAt: 1,
        }),
      ),
      rows(
        M.MaintenanceRecord.find({
          ...mine,
          status: { $in: ['Planned', 'In Progress', 'Awaiting approval'] },
        }).sort({ createdAt: 1 }),
      ),
      rows(
        M.MaintenanceRecord.find({
          $and: [mine, { _id: { $nin: due } }],
          status: 'Planned',
          kind: 'Preventive',
        }).sort({ dueAt: 1 }),
      ),
      rows(M.MaintenanceRecord.find({ _id: { $in: due } }).sort({ dueAt: 1 })),
      allows(req.user, 'equipment:read')
        ? M.Equipment.find({
            deletedAt: null,
            status: { $in: ['Under Maintenance', 'Out of Service'] },
          })
            .select('name code status currentLocation engineHours')
            .lean()
        : [],
      allows(req.user, 'parts:read')
        ? M.SparePart.find({
            deletedAt: null,
            $expr: { $lte: ['$stock', '$reorderLevel'] },
          })
            .select('sku name stock reorderLevel')
            .sort({ stock: 1 })
            .lean()
        : [],
      M.PartRequest.countDocuments({
        requestedBy: req.user._id,
        status: 'Requested',
      }),
    ]);
  return {
    linked: mine._id !== null,
    counts: {
      reports: reports.length,
      assigned: assigned.length,
      machines: machines.length,
      upcoming: upcoming.length,
      overdue: overdue.length,
      lowParts: parts.length,
      partRequests: requests,
    },
    lists: {
      reports,
      assigned,
      upcoming: upcoming.slice(0, 8),
      overdue,
      machines,
      parts: parts.slice(0, 8),
    },
  };
}
/** Meter readings of one machine, from completed jobs, inspections and diesel fills. */
export async function engineHours(req) {
  const { equipment } = form({ equipment: id }).parse(req.query);
  const machine = await one(
    M.Equipment,
    { _id: equipment, deletedAt: null },
    null,
  );
  const [jobs, inspections, fuel] = await Promise.all([
    M.Job.find({ equipment, completedAt: { $ne: null } })
      .sort({ completedAt: -1 })
      .limit(50)
      .lean(),
    M.MaintenanceRecord.find({
      equipment,
      'activity.engineHours': { $exists: true },
    })
      .limit(50)
      .lean(),
    M.FuelRecord.find({ equipment }).sort({ date: -1 }).limit(50).lean(),
  ]);
  const readings = [
    ...jobs.map((j) => ({
      at: j.completedAt,
      hours: j.endReading,
      source: 'Field job',
      note: `${j.workingHours} h worked`,
    })),
    ...inspections.flatMap((r) =>
      r.activity
        .filter((a) => a.engineHours !== undefined)
        .map((a) => ({
          at: a.at,
          hours: a.engineHours,
          source: 'Inspection',
          note: a.note,
        })),
    ),
    ...fuel.map((f) => ({
      at: f.date,
      hours: f.engineHours,
      source: 'Diesel fill',
      note: `${f.litres} L`,
    })),
  ].sort((a, b) => b.at - a.at);
  return {
    equipment: {
      _id: machine._id,
      name: machine.name,
      code: machine.code,
      engineHours: machine.engineHours,
    },
    readings: readings.slice(0, 60),
  };
}
