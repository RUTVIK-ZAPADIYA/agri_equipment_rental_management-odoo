import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CircleCheck,
} from 'lucide-react';
import {
  EmptyState,
  ErrorState,
  Loading,
  Panel,
} from '../../components/common';
import { DateRange, useDateRange } from '../../components/DateRange';
import { AttentionList } from '../../components/shell/Notices';
import { SimpleTable } from '../../components/table/DataTable';
import { col, periodColumn } from '../../components/table/columns';
import { ChartPanel } from '../../components/ChartPanel';
import { TimeBars } from '../../components/charts/TimeBars';
import { Tabs } from '../../components/ui/tabs';
import { useApi, useReport } from '../../hooks/useApi';
import { useAttention } from '../../hooks/useAttention';
import { useLive } from '../../hooks/useLive';
import { money, number, shortMoney } from '../../utils/format';
import {
  daysBetween,
  fillPeriods,
  previousRange,
  today,
} from '../../utils/period';

export const more = (to, label = 'View all') => (
  <Link className="text-link more" to={to}>
    {label}
    <ArrowRight size={14} />
  </Link>
);
/** The only list of waiting work. It keeps itself up to date. */
export function Attention() {
  const { data, error, reload } = useAttention();
  useLive(reload);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) reload();
    }, 60000);
    return () => clearInterval(timer);
  }, [reload]);
  const waiting = data?.filter((a) => a.count);
  return (
    <Panel title="Needs attention">
      {waiting?.length ? (
        <AttentionList items={waiting} />
      ) : error ? (
        <ErrorState message={error} retry={reload} />
      ) : !waiting ? (
        <Loading rows={3} />
      ) : (
        <EmptyState
          title="Nothing is waiting"
          description="Requests, due services and low stock will show here."
          icon={CircleCheck}
        />
      )}
    </Panel>
  );
}
const received = [{ key: 'receivedPaise', label: 'Received' }];
const total = (rows) => rows?.reduce((sum, r) => sum + r.receivedPaise, 0);
function Change({ now, before }) {
  // A comparison is shown only when there is a real earlier period to compare with.
  if (!before) return null;
  const change = ((now - before) / before) * 100;
  const Icon = change < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <span>
      <b className={`change ${change < 0 ? 'down' : 'up'}`}>
        <Icon size={14} aria-hidden="true" />
        {number(Math.abs(change), 1)}%
      </b>{' '}
      {change < 0 ? 'less' : 'more'} than the period before
    </span>
  );
}
export function Revenue() {
  const [range, setRange] = useDateRange('month');
  const length = daysBetween(range.from, range.to);
  const report = (dates) => ({
    report: 'revenue',
    period: length <= 45 ? 'day' : length <= 190 ? 'week' : 'month',
    from: dates.from,
    to: dates.to,
  });
  const { data, error, reload, loading, params } = useReport(report(range));
  const previous = useReport(report(previousRange(range)));
  return (
    <Panel
      title="Revenue received"
      actions={
        <div className="panel-tools">
          <DateRange value={range} onChange={setRange} />
          {more('/reports?report=revenue', 'Open report')}
        </div>
      }
    >
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : !data ? (
        <Loading rows={5} />
      ) : !data.length ? (
        <EmptyState
          title="No payments in this period"
          description="Choose a wider date range, or collect a payment from an open invoice."
        />
      ) : (
        <div className={`refreshable ${loading ? 'stale' : ''}`}>
          <p className="figure">
            {money(total(data))}
            {/* Compare only once both periods have arrived. */}
            {!loading && !previous.loading && (
              <Change now={total(data)} before={total(previous.data)} />
            )}
          </p>
          <TimeBars
            data={fillPeriods(data, params.period, params, {
              receivedPaise: 0,
            })}
            series={received}
            format={money}
            axis={shortMoney}
          />
        </div>
      )}
    </Panel>
  );
}
// Roles without access to accounts see the fixed six-month series the dashboard API gives them.
export function RevenueTrend({ trend }) {
  const rows = trend.map((r) => ({
    period: r._id,
    receivedPaise: r.amountPaise,
  }));
  return (
    <ChartPanel
      title="Revenue received"
      description="Last six months"
      file="revenue"
      rows={rows}
      columns={[periodColumn, col('receivedPaise', 'Received', 'money')]}
      empty={
        <EmptyState
          title="No payments yet"
          description="Payments you record will be charted here."
        />
      }
    >
      <TimeBars
        data={rows}
        series={received}
        format={money}
        axis={shortMoney}
      />
    </ChartPanel>
  );
}
const bookingColumns = [
  col('number', 'Booking'),
  col('farmer.name', 'Farmer'),
  col('service.name', 'Service'),
  col('startAt', 'Start', 'datetime'),
  col('status', 'Status', 'badge'),
];
function dayBounds(day = today()) {
  const from = new Date(day + 'T00:00:00');
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}
export function BookingActivity({ upcoming, onOpen }) {
  const [tab, setTab] = useState('today');
  const [bounds] = useState(() => dayBounds());
  const now = useApi('/bookings', { ...bounds, limit: 50 });
  // The day’s list has to follow what is confirmed or cancelled from here.
  useLive(now.reload);
  const source =
    tab === 'today'
      ? {
          ...now,
          rows: now.data?.items
            .filter((b) => b.status !== 'Cancelled')
            .slice(0, 6),
          empty: 'No bookings today',
        }
      : { rows: upcoming.slice(0, 6), empty: 'Nothing scheduled ahead' };
  return (
    <Panel title="Bookings" flush actions={more('/bookings')}>
      <div className="panel-tabs">
        <Tabs
          label="Bookings"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'today', label: 'Today' },
            { id: 'upcoming', label: 'Upcoming' },
          ]}
        />
      </div>
      {source.error ? (
        <ErrorState message={source.error} retry={source.reload} />
      ) : !source.rows ? (
        <Loading rows={4} />
      ) : (
        <SimpleTable
          columns={bookingColumns}
          rows={source.rows}
          onOpen={onOpen}
          empty={{
            title: source.empty,
            description: 'New bookings appear here as they are created.',
            icon: CalendarDays,
          }}
        />
      )}
    </Panel>
  );
}
