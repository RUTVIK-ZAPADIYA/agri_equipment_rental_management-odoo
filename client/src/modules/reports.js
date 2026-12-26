import { col, periodColumn } from '../components/table/columns';
import { date, number } from '../utils/format';
const percent = (key, label) =>
  col(key, label, null, {
    align: 'right',
    render: (r) => `${number(r[key], 2)}%`,
  });
const machine = col('machine', 'Machine');
const balances = [
  col('invoices', 'Invoices', 'number'),
  col('invoicedPaise', 'Invoiced', 'money'),
  col('paidPaise', 'Received', 'money'),
  col('outstandingPaise', 'Outstanding', 'money'),
];
const costs = (r) => r.fuelPaise + r.repairsPaise + r.partsPaise + r.otherPaise;
/** `api` is the report the server calculates; several views read the same one. */
export const reports = {
  revenue: {
    group: 'Money',
    label: 'Revenue received',
    api: 'revenue',
    periods: true,
    note: 'Payments received, by the date they were collected.',
    columns: [
      periodColumn,
      col('payments', 'Payments', 'number'),
      col('receivedPaise', 'Received', 'money'),
    ],
    chart: { value: 'receivedPaise' },
  },
  expenses: {
    group: 'Money',
    label: 'Recorded expenses',
    entries: true,
    note: 'Entries from the expense ledger: instalments, wages, machine and other costs. Diesel fills, repairs and stock have their own reports.',
    columns: [
      col('category', 'Category'),
      col('entries', 'Entries', 'number'),
      col('amountPaise', 'Amount', 'money'),
    ],
    chart: { value: 'amountPaise', name: 'category' },
  },
  farmers: {
    group: 'Money',
    label: 'Farmer balances',
    api: 'farmers',
    note: 'Invoices issued in the period and what is still owed on them.',
    columns: [col('name', 'Farmer'), col('village', 'Village'), ...balances],
    chart: { value: 'outstandingPaise', name: 'name' },
  },
  villages: {
    group: 'Money',
    label: 'Village balances',
    api: 'villages',
    note: 'Invoices issued in the period, by the farmer’s village.',
    columns: [col('name', 'Village'), ...balances],
    chart: { value: 'invoicedPaise', name: 'name' },
  },
  machines: {
    group: 'Fleet',
    label: 'Machine profitability',
    api: 'machines',
    note: 'Billed revenue less diesel, repairs, parts and machine expenses.',
    columns: [
      machine,
      col('jobs', 'Jobs', 'number'),
      col('invoicedPaise', 'Billed', 'money'),
      col('costPaise', 'Costs', 'money', { value: costs }),
      col('marginPaise', 'Margin', 'money'),
    ],
    chart: { value: 'marginPaise', name: 'machine' },
  },
  utilization: {
    group: 'Fleet',
    operational: true,
    label: 'Fleet utilization',
    api: 'machines',
    note: 'Hours worked as a share of every hour in the period, day and night.',
    columns: [
      machine,
      col('jobs', 'Jobs', 'number'),
      col('hours', 'Hours worked', 'hours'),
      percent('utilizationPercent', 'Utilization'),
      col('downtimeMinutes', 'Downtime', 'duration'),
    ],
    chart: { value: 'hours', name: 'machine', unit: 'h' },
  },
  fuel: {
    group: 'Fleet',
    label: 'Fuel',
    api: 'machines',
    note: 'Diesel filled from the log, and diesel consumed as reported on jobs.',
    columns: [
      machine,
      col('filledLitres', 'Filled', 'litres'),
      col('consumedLitres', 'Used on jobs', 'litres'),
      col('fuelPaise', 'Diesel cost', 'money'),
      col('perHour', 'Used per hour', null, {
        align: 'right',
        value: (r) =>
          r.hours ? Number((r.consumedLitres / r.hours).toFixed(2)) : null,
        render: (r) =>
          r.hours ? `${number(r.consumedLitres / r.hours)} L` : '—',
      }),
    ],
    chart: { value: 'fuelPaise', name: 'machine' },
  },
  maintenance: {
    group: 'Fleet',
    label: 'Maintenance costs',
    api: 'machines',
    note: 'Completed repairs, parts used and time out of service.',
    columns: [
      machine,
      col('repairsPaise', 'Repairs', 'money'),
      col('partsPaise', 'Parts used', 'money'),
      col('upkeepPaise', 'Total', 'money', {
        value: (r) => r.repairsPaise + r.partsPaise,
      }),
      col('downtimeMinutes', 'Downtime', 'duration'),
    ],
    chart: { value: (r) => r.repairsPaise + r.partsPaise, name: 'machine' },
  },
  bookings: {
    group: 'Work',
    operational: true,
    label: 'Bookings',
    api: 'bookings',
    periods: true,
    note: 'Bookings by start date, source and current status.',
    columns: [
      periodColumn,
      col('source', 'Source'),
      col('status', 'Status', 'badge'),
      col('bookings', 'Bookings', 'number'),
    ],
    chart: { value: 'bookings', name: 'status' },
  },
  operators: {
    group: 'Work',
    operational: true,
    label: 'Operator performance',
    api: 'operators',
    note: 'Completed jobs only.',
    columns: [
      col('operator', 'Operator'),
      col('jobs', 'Jobs', 'number'),
      col('workingHours', 'Hours', 'hours'),
      col('acres', 'Area covered', 'acres'),
      col('litres', 'Fuel used', 'litres'),
    ],
    chart: { value: 'workingHours', name: 'operator', unit: 'h' },
  },
};
export function groupExpenses(items, { from, to }) {
  const totals = new Map();
  for (const e of items) {
    const day = new Date(Date.parse(e.date) + 19800000)
      .toISOString()
      .slice(0, 10);
    if (day < from || day > to) continue;
    const row = totals.get(e.category) || {
      category: e.category,
      entries: 0,
      amountPaise: 0,
    };
    row.entries += 1;
    row.amountPaise += e.amountPaise;
    totals.set(e.category, row);
  }
  return Array.from(totals.values()).sort(
    (a, b) => b.amountPaise - a.amountPaise,
  );
}
export const rangeText = ({ from, to }) => `${date(from)} to ${date(to)}`;
