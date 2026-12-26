import * as M from '../../models/index.js';
import { allows } from '../../config/permissions.js';
import { notify } from '../../services/notify.js';
import { transaction } from '../operations/shared.js';
import { recordRun } from './auditManager.js';
import { rupees } from './notificationEngine.js';
const hour = 3600000;
const day = 24 * hour;
const india = 5.5 * hour;
const midnight = (time) => Math.floor((time + india) / day) * day - india;
const title = {
  daily: 'Daily summary',
  weekly: 'Weekly summary',
  monthly: 'Monthly summary',
};
/** The latest period of each kind whose report time has passed. */
export function periods(now, at) {
  // Work as if the day began at the report time.
  const today = midnight(now - at * hour);
  const local = new Date(today + india);
  const sunday = today - local.getUTCDay() * day;
  const first =
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - india;
  const before =
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - 1, 1) - india;
  return {
    daily: { from: today, to: today + day, sent: today + at * hour },
    weekly: {
      from: sunday - 6 * day,
      to: sunday + day,
      sent: sunday + at * hour,
    },
    monthly: { from: before, to: first, sent: first + at * hour },
  };
}
const sum = async (model, match, value) =>
  (
    await model.aggregate([
      { $match: match },
      { $group: { _id: null, total: { $sum: value } } },
    ])
  )[0]?.total || 0;
/** Figures from the records themselves. `money` is added only for those who may see it. */
export async function figures(from, to, money) {
  const within = { $gte: new Date(from), $lt: new Date(to) };
  const booked = (filter) => M.Booking.countDocuments(filter);
  const [received, confirmed, pending, waiting, cancelled, completed] =
    await Promise.all([
      booked({ createdAt: within }),
      booked({ 'history.action': 'confirm', 'history.at': within }),
      booked({ status: 'Pending' }),
      booked({
        'queue.state': { $in: ['Waiting', 'Attention'] },
        status: 'Pending',
      }),
      booked({ history: { $elemMatch: { action: 'cancel', at: within } } }),
      M.Job.countDocuments({ completedAt: within }),
    ]);
  const delayed = await M.Notification.distinct('key', {
    key: /^delayed:/,
    createdAt: within,
  });
  const work = await M.Job.aggregate([
    { $match: { completedAt: within } },
    {
      $group: {
        _id: '$employee',
        hours: { $sum: '$workingHours' },
        jobs: { $sum: 1 },
      },
    },
    { $sort: { hours: -1 } },
    { $limit: 5 },
  ]);
  const people = await M.Employee.find({ _id: { $in: work.map((w) => w._id) } })
    .select('name')
    .lean();
  const hours = await sum(M.Job, { completedAt: within }, '$workingHours');
  const [machines, down, services] = await Promise.all([
    M.Equipment.countDocuments({ deletedAt: null }),
    M.Equipment.countDocuments({
      deletedAt: null,
      status: { $in: ['Out of Service', 'Under Maintenance'] },
    }),
    M.MaintenanceRecord.countDocuments({
      status: { $in: ['Reported', 'Planned'] },
    }),
  ]);
  const used = await M.Job.distinct('equipment', { completedAt: within });
  const facts = [
    ['Requests received', received],
    ['Bookings confirmed', confirmed],
    ['Pending now', pending],
    ['Of these, waiting for resources or a decision', waiting],
    ['Cancelled', cancelled],
    ['Jobs finished', completed],
    [
      'Late starts or finishes',
      new Set(delayed.map((k) => k.split(':').slice(0, 3).join(':'))).size,
    ],
    [
      'Machines used',
      `${used.length} of ${machines}, ${Number(hours.toFixed(1))} engine hours`,
    ],
    [
      'Operator work',
      work
        .map(
          (w) =>
            `${people.find((p) => p._id.equals(w._id))?.name || 'Unknown'} ${Number(w.hours.toFixed(1))} h`,
        )
        .join(', ') || 'None',
    ],
    ['Machines out of service', down],
    ['Open services and breakdowns', services],
  ];
  if (money) {
    const [billed, collected, outstanding] = await Promise.all([
      sum(
        M.Invoice,
        { issuedAt: within, status: { $ne: 'Void' } },
        '$totalPaise',
      ),
      sum(M.Payment, { paidAt: within }, '$amountPaise'),
      sum(
        M.Invoice,
        { status: { $in: ['Issued', 'Partially Paid'] } },
        { $subtract: ['$totalPaise', '$paidPaise'] },
      ),
    ]);
    facts.push(
      ['Billed', rupees(billed)],
      ['Collected', rupees(collected)],
      ['Outstanding now', rupees(outstanding)],
    );
  }
  return facts.map(([label, value]) => [label, String(value)]);
}
const date = (time) =>
  new Date(time).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
  });
/** Sends each summary once, to people who may read reports. */
export async function sendReports(settings, now = Date.now()) {
  const due = periods(now, settings.reports.hour);
  for (const [kind, period] of Object.entries(due)) {
    // After a long stop an old summary is no longer news.
    if (!settings.reports[kind].enabled || now - period.sent > 2 * day)
      continue;
    const key = `report:${kind}:${period.from}`;
    const people = (
      await M.User.find({ active: true, deletedAt: null })
    ).filter((u) => allows(u, 'reports:read'));
    if (!people.length) continue;
    const range =
      kind === 'daily'
        ? date(period.from)
        : `${date(period.from)} to ${date(period.to - 1)}`;
    const groups = [true, false]
      .map((money) => ({
        money,
        users: people.filter((u) => allows(u, 'accounts:write') === money),
      }))
      .filter((g) => g.users.length);
    for (const group of groups)
      group.facts = await figures(period.from, period.to, group.money);
    await transaction(async (session) => {
      const run = await recordRun(
        {
          key,
          workflow: 'Reports',
          trigger: 'Schedule',
          decision: `${title[kind]} sent`,
          reason: `${range}, to ${people.length} ${people.length === 1 ? 'person' : 'people'}.`,
          status: 'Succeeded',
        },
        session,
      );
      if (!run) return;
      for (const { money, users, facts } of groups)
        await notify(
          users.map((u) => u._id),
          title[kind],
          `${range}: ${facts
            .slice(0, 2)
            .map(([label, value]) => `${label.toLowerCase()} ${value}`)
            .join(', ')}.`,
          {
            session,
            key: `${key}:${money}`,
            event: 'report.summary',
            facts,
            path: '/reports',
          },
        );
    });
  }
}
