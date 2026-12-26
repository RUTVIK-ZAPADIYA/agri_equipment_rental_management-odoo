import { z } from 'zod';
import * as M from '../../models/index.js';
import { assert } from '../../utils/errors.js';
import { form } from './shared.js';
const filters = form({
  report: z.enum([
    'revenue',
    'bookings',
    'farmers',
    'villages',
    'machines',
    'operators',
  ]),
  period: z.enum(['day', 'week', 'month', 'season']),
  from: z.iso.date(),
  to: z.iso.date(),
});
const formats = { day: '%Y-%m-%d', week: '%G-W%V', month: '%Y-%m' };
function periodGroup(period, field) {
  return period === 'season'
    ? { $ifNull: ['$rental.season', 'Unspecified'] }
    : {
        $dateToString: {
          date: field,
          format: formats[period],
          timezone: 'Asia/Kolkata',
        },
      };
}
const join = (model, field, as) => [
  {
    $lookup: {
      from: model.collection.name,
      localField: field,
      foreignField: '_id',
      as,
    },
  },
  { $unwind: { path: '$' + as, preserveNullAndEmptyArrays: true } },
];
const sum = (field) => ({ $sum: field });
async function byMachine(range) {
  const group = (model, time, filter, values) =>
    model.aggregate([
      { $match: { ...filter, [time]: range } },
      { $group: { _id: '$equipment', ...values } },
    ]);
  const [machines, ...groups] = await Promise.all([
    M.Equipment.find().select('name code').lean(),
    group(
      M.Invoice,
      'issuedAt',
      { status: { $nin: ['Draft', 'Void'] } },
      { invoicedPaise: sum('$totalPaise') },
    ),
    group(
      M.Job,
      'completedAt',
      { status: 'Completed' },
      {
        jobs: sum(1),
        hours: sum('$workingHours'),
        consumedLitres: sum('$fuelLitres'),
      },
    ),
    group(
      M.FuelRecord,
      'date',
      {},
      { fuelPaise: sum('$costPaise'), filledLitres: sum('$litres') },
    ),
    group(
      M.MaintenanceRecord,
      'completedAt',
      { status: 'Completed' },
      {
        repairsPaise: sum('$costPaise'),
        downtimeMinutes: sum('$downtimeMinutes'),
      },
    ),
    group(
      M.InventoryTransaction,
      'createdAt',
      { type: 'Consumption' },
      { partsPaise: sum({ $multiply: ['$quantity', '$unitCostPaise'] }) },
    ),
    group(
      M.Expense,
      'date',
      { category: { $in: ['Machine expense', 'Other'] } },
      { otherPaise: sum('$amountPaise') },
    ),
  ]);
  const totals = new Map(
    machines.map((m) => [
      String(m._id),
      {
        machine: m.code + ' · ' + m.name,
        jobs: 0,
        hours: 0,
        consumedLitres: 0,
        filledLitres: 0,
        downtimeMinutes: 0,
        invoicedPaise: 0,
        fuelPaise: 0,
        repairsPaise: 0,
        partsPaise: 0,
        otherPaise: 0,
      },
    ]),
  );
  for (const { _id, ...metrics } of groups.flat())
    if (totals.has(String(_id)))
      Object.assign(totals.get(String(_id)), metrics);
  return Array.from(totals.values(), (m) => ({
    ...m,
    utilizationPercent: Number(
      ((100 * m.hours * 3600000) / (range.$lt - range.$gte)).toFixed(2),
    ),
    marginPaise:
      m.invoicedPaise -
      m.fuelPaise -
      m.repairsPaise -
      m.partsPaise -
      m.otherPaise,
  }));
}
/** Reports that carry no money, or whose money columns can be left out. */
const operational = ['bookings', 'operators', 'machines'];
export async function reports(query, financial) {
  const { report, period, from, to } = filters.parse(query);
  assert(
    financial || operational.includes(report),
    403,
    'You do not have permission for financial reports.',
  );
  assert(from <= to, 422, 'Start date must precede the end date.');
  const range = {
    $gte: new Date(from + 'T00:00:00+05:30'),
    $lt: new Date(Date.parse(to + 'T00:00:00+05:30') + 86400000),
  };
  if (report === 'machines') {
    const rows = await byMachine(range);
    return financial
      ? rows
      : rows.map((row) =>
          Object.fromEntries(
            Object.entries(row).filter(([key]) => !key.endsWith('Paise')),
          ),
        );
  }
  if (report === 'revenue')
    return M.Payment.aggregate([
      { $match: { paidAt: range } },
      ...join(M.Invoice, 'invoice', 'bill'),
      ...join(M.Booking, 'bill.booking', 'rental'),
      {
        $group: {
          _id: periodGroup(period, '$paidAt'),
          payments: sum(1),
          receivedPaise: sum('$amountPaise'),
        },
      },
      { $project: { _id: 0, period: '$_id', payments: 1, receivedPaise: 1 } },
      { $sort: { period: 1 } },
    ]);
  if (report === 'bookings')
    return M.Booking.aggregate([
      { $match: { startAt: range } },
      { $set: { rental: { season: '$season' } } },
      {
        $group: {
          _id: {
            period: periodGroup(period, '$startAt'),
            source: '$source',
            status: '$status',
          },
          bookings: sum(1),
        },
      },
      {
        $project: {
          _id: 0,
          period: '$_id.period',
          source: '$_id.source',
          status: '$_id.status',
          bookings: 1,
        },
      },
      { $sort: { period: 1 } },
    ]);
  if (report === 'operators')
    return M.Job.aggregate([
      { $match: { completedAt: range, status: 'Completed' } },
      {
        $group: {
          _id: '$employee',
          jobs: sum(1),
          acres: sum('$areaAcres'),
          workingHours: sum('$workingHours'),
          litres: sum('$fuelLitres'),
        },
      },
      ...join(M.Employee, '_id', 'driver'),
      {
        $project: {
          _id: 0,
          operator: '$driver.name',
          jobs: 1,
          acres: 1,
          workingHours: 1,
          litres: 1,
        },
      },
      { $sort: { jobs: -1 } },
    ]);
  const village = report === 'villages';
  return M.Invoice.aggregate([
    { $match: { issuedAt: range, status: { $nin: ['Void', 'Draft'] } } },
    ...join(M.Farmer, 'farmer', 'customer'),
    ...join(M.Village, 'customer.village', 'location'),
    {
      $group: {
        _id: village ? '$customer.village' : '$farmer',
        name: { $first: village ? '$location.name' : '$customer.name' },
        village: { $first: '$location.name' },
        invoices: sum(1),
        invoicedPaise: sum('$totalPaise'),
        paidPaise: sum('$paidPaise'),
        outstandingPaise: sum({ $subtract: ['$totalPaise', '$paidPaise'] }),
      },
    },
    { $project: { _id: 0, ...(village ? { village: 0 } : {}) } },
    { $sort: { outstandingPaise: -1 } },
  ]);
}
