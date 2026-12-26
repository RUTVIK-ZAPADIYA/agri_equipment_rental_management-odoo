import * as M from '../../models/index.js';
import { indiaTime, notify, notifyHolders } from '../../services/notify.js';
import { dueRecords } from './maintenance.js';
const minute = 60000;
// Old records from before alerts existed must not flood anyone.
const recent = 2 * 1440 * minute;
/**
 * Alerts caused by time passing rather than by someone's action. Every alert has
 * a key, so running this often, or on two servers, still delivers it once.
 */
export async function raiseAlerts(now = Date.now()) {
  const late = new Date(now - 15 * minute);
  const since = new Date(now - recent);
  const bookings = await M.Booking.find({
    status: { $in: ['Confirmed', 'In Progress'] },
    $or: [
      { startAt: { $gte: since, $lt: late } },
      { endAt: { $gte: since, $lt: late } },
    ],
  }).select('number startAt endAt');
  const byId = new Map(bookings.map((b) => [b.id, b]));
  const jobs = await M.Job.find({
    booking: { $in: bookings.map((b) => b._id) },
    status: { $in: ['Scheduled', 'In Progress'] },
  });
  for (const job of jobs) {
    const booking = byId.get(String(job.booking));
    const waiting = job.status === 'Scheduled';
    if ((waiting ? booking.startAt : booking.endAt) >= late) continue;
    await notifyHolders(
      'dispatch:write',
      'Job delayed',
      waiting
        ? `${booking.number} was due to start ${indiaTime(booking.startAt)}.`
        : `${booking.number} was due to finish ${indiaTime(booking.endAt)}.`,
      {
        key: `delayed:${job.id}:${job.status}`,
        event: 'manager.delayed',
        record: booking,
        path: `/bookings?find=${booking.number}`,
      },
    );
  }
  const due = await M.MaintenanceRecord.find({
    _id: { $in: await dueRecords({}) },
  })
    .populate('mechanic', 'user')
    .populate('equipment', 'name code');
  for (const record of due)
    await notify(
      [record.mechanic?.user],
      'Service due',
      `${record.equipment.code} · ${record.equipment.name} · ${record.description}`,
      {
        key: `service:${record.id}`,
        event: 'service.due',
        record: record.equipment,
        path: '/maintenance?tab=serviceDue',
      },
    );
  const tasks = await M.Task.find({
    status: 'Open',
    assignee: { $ne: null },
    dueAt: { $gte: since, $lte: new Date(now) },
  });
  for (const task of tasks)
    await notify(
      [task.assignee],
      task.kind === 'Payment collection'
        ? 'Payment collection due'
        : 'Task due',
      task.title,
      {
        key: `task:${task.id}`,
        event: 'task.assigned',
        record: task,
        path: '/tasks',
      },
    );
}
export function startAlerts(every = 5 * minute) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await raiseAlerts();
    } catch (error) {
      console.error('Alerts could not be raised:', error.message);
    } finally {
      running = false;
    }
  };
  run();
  const timer = setInterval(run, every);
  timer.unref();
  return () => clearInterval(timer);
}
