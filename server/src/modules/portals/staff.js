import * as M from '../../models/index.js';
import { allows } from '../../config/permissions.js';
import { bookingRows } from './shared.js';
const taskRows = (filter, limit = 8) =>
  M.Task.find({ status: 'Open', ...filter })
    .populate('farmer', 'name phone')
    .populate('booking', 'number')
    .populate('invoice', 'number status')
    .populate('assignee', 'name')
    .populate('notes.by', 'name')
    .sort({ dueAt: 1, createdAt: 1 })
    .limit(limit)
    .lean();
export async function staffDashboard({ user }) {
  const now = new Date();
  const tasks = allows(user, 'tasks:work');
  const mine = { assignee: user._id };
  const lists = {};
  const counts = {};
  const load = async (name, model, filter, rows) => {
    [counts[name], lists[name]] = await Promise.all([
      model.countDocuments(filter),
      rows(filter),
    ]);
  };
  const bookings = (sort) => (filter) =>
    bookingRows(M.Booking.find(filter).sort(sort));
  await Promise.all([
    tasks &&
      load(
        'tasks',
        M.Task,
        {
          status: 'Open',
          kind: { $in: ['Task', 'Follow-up'] },
          ...mine,
        },
        taskRows,
      ),
    tasks &&
      load(
        'inquiries',
        M.Task,
        {
          status: 'Open',
          kind: 'Farmer inquiry',
          assignee: { $in: [user._id, null] },
        },
        taskRows,
      ),
    tasks &&
      allows(user, 'billing:write') &&
      load(
        'collections',
        M.Task,
        {
          status: 'Open',
          kind: 'Payment collection',
          assignee: { $in: [user._id, null] },
        },
        taskRows,
      ),
    allows(user, 'bookings:read') &&
      load(
        'requests',
        M.Booking,
        { status: 'Pending' },
        bookings({ createdAt: -1 }),
      ),
    allows(user, 'bookings:read') &&
      load(
        'upcoming',
        M.Booking,
        { status: 'Confirmed', startAt: { $gte: now } },
        bookings({ startAt: 1 }),
      ),
  ]);
  const activities = await M.AuditLog.find({
    actor: user._id,
    action: { $nin: ['login', 'logout'] },
  })
    .select('action resource summary createdAt')
    .sort({ createdAt: -1 })
    .limit(8)
    .lean();
  return { counts, lists, activities };
}
