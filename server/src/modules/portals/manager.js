import * as M from '../../models/index.js';
import { allows } from '../../config/permissions.js';
import { bookingRows, runsToday, today } from './shared.js';
const jobRows = (query) =>
  query
    .select('booking equipment employee status startedAt completedAt')
    .populate('booking', 'number startAt endAt')
    .populate('equipment', 'name code')
    .populate('employee', 'name phone')
    .lean();
async function bookings(range) {
  const live = { status: { $ne: 'Cancelled' }, ...runsToday(range) };
  const queue = {
    status: 'Confirmed',
    allocated: { $ne: true },
    endAt: { $gt: new Date() },
  };
  const [
    todayCount,
    pending,
    confirmed,
    waiting,
    todayList,
    requests,
    dispatch,
  ] = await Promise.all([
    M.Booking.countDocuments(live),
    M.Booking.countDocuments({ status: 'Pending' }),
    M.Booking.countDocuments({
      status: 'Confirmed',
      endAt: { $gt: new Date() },
    }),
    M.Booking.countDocuments(queue),
    bookingRows(M.Booking.find(live).sort({ startAt: 1 })),
    bookingRows(M.Booking.find({ status: 'Pending' }).sort({ startAt: 1 })),
    bookingRows(M.Booking.find(queue).sort({ priority: 1, startAt: 1 })),
  ]);
  return {
    counts: {
      todaysBookings: todayCount,
      pendingRequests: pending,
      confirmedBookings: confirmed,
      pendingDispatch: waiting,
    },
    lists: { todaysBookings: todayList, requests, dispatch },
  };
}
async function fieldwork() {
  const now = new Date();
  const jobs = await jobRows(
    M.Job.find({
      status: {
        $in: [
          'Scheduled',
          'In Progress',
          'Awaiting confirmation',
          'Awaiting verification',
          'Returned',
        ],
      },
    }),
  );
  const planned = jobs
    .filter((j) => j.booking)
    .sort((a, b) => a.booking.startAt - b.booking.startAt);
  const is = (status) => planned.filter((j) => j.status === status);
  const delayed = planned.filter(
    (j) =>
      (j.status === 'Scheduled' && j.booking.startAt < now) ||
      (j.status === 'In Progress' && j.booking.endAt < now),
  );
  const upcoming = is('Scheduled').filter((j) => j.booking.startAt >= now);
  const active = is('In Progress');
  const verify = is('Awaiting verification');
  return {
    counts: {
      activeOperators: new Set(active.map((j) => String(j.employee?._id))).size,
      activeJobs: active.length,
      upcomingJobs: upcoming.length,
      delayedJobs: delayed.length,
      pendingVerification: verify.length,
    },
    lists: {
      activeJobs: active.slice(0, 8),
      upcomingJobs: upcoming.slice(0, 8),
      delayedJobs: delayed.slice(0, 8),
      verification: verify.slice(0, 8),
    },
  };
}
async function fleet() {
  const groups = await M.Equipment.aggregate([
    { $match: { deletedAt: null } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  const count = (status) => groups.find((g) => g._id === status)?.count || 0;
  return {
    counts: {
      availableEquipment: count('Available'),
      equipmentInUse: count('In Use'),
      equipmentDown: count('Out of Service') + count('Under Maintenance'),
    },
  };
}
async function repairs() {
  const [reported, approvals] = await Promise.all([
    M.MaintenanceRecord.countDocuments({ status: 'Reported' }),
    M.MaintenanceRecord.countDocuments({ status: 'Awaiting approval' }),
  ]);
  return {
    counts: { reportedBreakdowns: reported, repairApprovals: approvals },
  };
}
/** Each block appears only when this manager may open the module behind it. */
export async function managerDashboard({ user }) {
  const blocks = await Promise.all([
    allows(user, 'bookings:read') && bookings(today()),
    allows(user, 'dispatch:write') && fieldwork(),
    allows(user, 'equipment:read') && fleet(),
    allows(user, 'maintenance:verify') && repairs(),
  ]);
  const parts = blocks.filter(Boolean);
  return {
    counts: Object.assign({}, ...parts.map((p) => p.counts)),
    lists: Object.assign({}, ...parts.map((p) => p.lists)),
  };
}
