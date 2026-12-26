import { useApi } from '../hooks/useApi';
import { ChartPanel } from '../components/ChartPanel';
import { EmptyState, PageHeader } from '../components/common';
import { RankBars } from '../components/charts/RankBars';
import { TimeBars } from '../components/charts/TimeBars';
import { DateRange, useDateRange } from '../components/DateRange';
import { col, periodColumn } from '../components/table/columns';
import { reports } from '../modules/reports';
import { daysBetween, fillPeriods } from '../utils/period';
import { money, number } from '../utils/format';
import { Revenue } from './dashboard/widgets';
const nothing = (
  <EmptyState
    title="No activity in this period"
    description="Try a wider date range."
  />
);
const statuses = [
  { key: 'Completed', label: 'Completed', color: 'var(--chart-1)' },
  { key: 'Confirmed', label: 'Confirmed', color: 'var(--chart-2)' },
  { key: 'Pending', label: 'Pending', color: 'var(--chart-3)' },
  { key: 'In Progress', label: 'In progress', color: 'var(--chart-4)' },
  { key: 'Cancelled', label: 'Cancelled', color: 'var(--chart-5)' },
];
const statusColumns = [
  periodColumn,
  ...statuses.map((s) =>
    col(s.key, s.label, 'number', { value: (r) => r[s.key] || 0 }),
  ),
];
function useReport(report, range, period = 'month') {
  return useApi('/operations/reports', {
    report,
    period,
    from: range.from,
    to: range.to,
  });
}
function Bookings({ range }) {
  const period = daysBetween(range.from, range.to) > 120 ? 'month' : 'week';
  const { data, error, reload } = useReport('bookings', range, period);
  const byPeriod = new Map();
  for (const r of data || []) {
    const row = byPeriod.get(r.period) || { period: r.period };
    row[r.status] = (row[r.status] || 0) + r.bookings;
    byPeriod.set(r.period, row);
  }
  const rows =
    data &&
    (data.length
      ? fillPeriods(Array.from(byPeriod.values()), period, range, {})
      : []);
  const used = statuses.filter((s) => data?.some((r) => r.status === s.key));
  return (
    <ChartPanel
      title="Bookings by status"
      description={`By start date, each ${period}`}
      file={`bookings-${range.from}-${range.to}`}
      rows={rows}
      columns={statusColumns}
      error={error}
      retry={reload}
      empty={nothing}
    >
      <TimeBars data={rows} series={used} format={number} />
    </ChartPanel>
  );
}
function Ranking({
  title,
  description,
  report,
  range,
  value,
  format,
  name,
  columns,
  only = (v) => v !== 0,
}) {
  const { data, error, reload } = useReport(report, range);
  const rows = data
    ?.filter((r) => only(value(r)))
    .sort((a, b) => value(b) - value(a));
  return (
    <ChartPanel
      title={title}
      description={description}
      file={`${title.toLowerCase().replaceAll(' ', '-')}-${range.from}-${range.to}`}
      rows={rows}
      columns={columns}
      error={error}
      retry={reload}
      empty={nothing}
    >
      <RankBars
        label={title}
        format={format}
        rows={(rows || [])
          .slice(0, 8)
          .map((r) => ({ name: r[name] || 'Not recorded', value: value(r) }))}
      />
    </ChartPanel>
  );
}
function Sources({ range }) {
  const { data, error, reload } = useReport('bookings', range);
  const totals = new Map();
  for (const r of data || [])
    totals.set(
      r.source || 'Not recorded',
      (totals.get(r.source || 'Not recorded') || 0) + r.bookings,
    );
  const all = Array.from(totals.values()).reduce((a, b) => a + b, 0);
  const rows =
    data &&
    Array.from(totals, ([name, bookings]) => ({ name, bookings })).sort(
      (a, b) => b.bookings - a.bookings,
    );
  return (
    <ChartPanel
      title="Where requests come from"
      description="Bookings by request source"
      file={`sources-${range.from}-${range.to}`}
      rows={rows}
      columns={[col('name', 'Source'), col('bookings', 'Bookings', 'number')]}
      error={error}
      retry={reload}
      empty={nothing}
    >
      <RankBars
        label="Bookings by source"
        format={(v) => `${number(v)} (${number((v / all) * 100, 0)}%)`}
        rows={(rows || []).map((r) => ({ name: r.name, value: r.bookings }))}
      />
    </ChartPanel>
  );
}
export function Analytics() {
  const [range, setRange] = useDateRange('year');
  return (
    <>
      <PageHeader
        title="Business analytics"
        description="Revenue, demand, fleet and people, from your own records."
      >
        <DateRange value={range} onChange={setRange} />
      </PageHeader>
      <div className="widgets">
        <div className="widget half">
          <Revenue range={range} />
        </div>
        <div className="widget half">
          <Bookings range={range} />
        </div>
        <div className="widget half">
          <Ranking
            title="Machine margin"
            description="Billed revenue less running costs"
            report="machines"
            range={range}
            value={(r) => r.marginPaise}
            format={money}
            name="machine"
            columns={reports.machines.columns}
          />
        </div>
        <div className="widget half">
          <Ranking
            title="Machine hours"
            description="Hours worked on completed jobs"
            report="machines"
            range={range}
            value={(r) => r.hours}
            format={(v) => `${number(v)} h`}
            name="machine"
            columns={reports.utilization.columns}
          />
        </div>
        <div className="widget third">
          <Ranking
            title="Village revenue"
            description="Invoiced, by the farmer’s village"
            report="villages"
            range={range}
            value={(r) => r.invoicedPaise}
            format={money}
            name="name"
            columns={reports.villages.columns}
          />
        </div>
        <div className="widget third">
          <Ranking
            title="Operator hours"
            description="Completed jobs"
            report="operators"
            range={range}
            value={(r) => r.workingHours}
            format={(v) => `${number(v)} h`}
            name="operator"
            columns={reports.operators.columns}
          />
        </div>
        <div className="widget third">
          <Sources range={range} />
        </div>
      </div>
    </>
  );
}
