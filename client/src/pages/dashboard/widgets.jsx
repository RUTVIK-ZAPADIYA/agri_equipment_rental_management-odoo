import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Boxes,
  CalendarDays,
  ClipboardList,
  HandCoins,
  Tractor,
  Users,
  Wrench,
  Activity as ActivityIcon,
} from 'lucide-react';
import {
  EmptyState,
  ErrorState,
  Loading,
  Panel,
} from '../../components/common';
import { SimpleTable } from '../../components/table/DataTable';
import { col, periodColumn } from '../../components/table/columns';
import { ChartPanel } from '../../components/ChartPanel';
import { TimeBars } from '../../components/charts/TimeBars';
import { Tabs } from '../../components/ui/tabs';
import { Button } from '../../components/ui/button';
import { useApi, useCollection, useReport } from '../../hooks/useApi';
import {
  ago,
  date,
  money,
  number,
  plural,
  shortMoney,
} from '../../utils/format';
import { daysBetween, fillPeriods, today } from '../../utils/period';
import { describeActivity } from '../../modules/activity';
import { equipmentStatuses } from '../../modules/config';
import { isOpenInvoice, outstanding } from '../../modules/views';

export const more = (to, label = 'View all') => (
  <Link className="text-link more" to={to}>
    {label}
    <ArrowRight size={14} />
  </Link>
);
const received = [{ key: 'receivedPaise', label: 'Received' }];
const revenueColumns = [
  periodColumn,
  col('payments', 'Payments', 'number'),
  col('receivedPaise', 'Received', 'money'),
];

export function Revenue({ range }) {
  const length = daysBetween(range.from, range.to);
  const [chosen, setChosen] = useState(null);
  const period =
    chosen || (length <= 45 ? 'day' : length <= 190 ? 'week' : 'month');
  const { data, error, reload, loading, params } = useReport({
    report: 'revenue',
    period,
    from: range.from,
    to: range.to,
  });
  const any = data?.length > 0;
  const rows =
    data &&
    (any
      ? fillPeriods(data, params.period, params, {
          payments: 0,
          receivedPaise: 0,
        })
      : []);
  return (
    <ChartPanel
      title="Revenue"
      description="Payments received from farmers"
      file={`revenue-${range.from}-${range.to}`}
      rows={rows}
      loading={loading}
      columns={revenueColumns}
      error={error}
      retry={reload}
      actions={
        <Tabs
          kind="segmented"
          label="Group revenue by"
          value={period}
          onChange={setChosen}
          items={[
            { id: 'day', label: 'Daily' },
            { id: 'week', label: 'Weekly' },
            { id: 'month', label: 'Monthly' },
            { id: 'season', label: 'Season' },
          ]}
        />
      }
      summary={
        any && (
          <p className="figure">
            {money(data.reduce((sum, r) => sum + r.receivedPaise, 0))}
            <span>
              from{' '}
              {plural(
                data.reduce((sum, r) => sum + r.payments, 0),
                'payment',
              )}
            </span>
          </p>
        )
      }
      empty={
        <EmptyState
          title="No payments in this period"
          description="Choose a wider date range, or collect a payment from an open invoice."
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
// Roles without access to accounts see the fixed six-month series the dashboard API gives them.
export function RevenueTrend({ trend }) {
  const rows = trend.map((r) => ({
    period: r._id,
    receivedPaise: r.amountPaise,
  }));
  return (
    <ChartPanel
      title="Revenue"
      description="Payments received, last six months"
      file="revenue"
      rows={rows}
      columns={[revenueColumns[0], revenueColumns[2]]}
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
export function Fleet({ stats, equipmentStatus }) {
  const count = (status) =>
    equipmentStatus.find((s) => s._id === status)?.count || 0;
  const slug = (status) => status.toLowerCase().replaceAll(' ', '-');
  return (
    <Panel
      title="Fleet status"
      description="Every machine, right now"
      actions={more('/equipment', 'Equipment')}
    >
      <p className="figure">
        {stats.available}
        <span>
          of {stats.equipment} {stats.equipment === 1 ? 'machine' : 'machines'}{' '}
          available
        </span>
      </p>
      <div className="fleet-bar" aria-hidden="true">
        {equipmentStatuses.filter(count).map((s) => (
          <i key={s} className={slug(s)} style={{ flexGrow: count(s) }} />
        ))}
      </div>
      <ul className="fleet-list">
        {equipmentStatuses.map((s) => (
          <li key={s}>
            <Link to={`/equipment?status=${encodeURIComponent(s)}`}>
              <i className={slug(s)} />
              {s}
              <strong>{count(s)}</strong>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
const bookingColumns = [
  col('number', 'Booking'),
  col('farmer.name', 'Farmer'),
  col('service.name', 'Service'),
  col('startAt', 'Start', 'datetime'),
  col('status', 'Status', 'badge'),
];
const confirmedAt = (b) =>
  b.history?.findLast((h) => h.action === 'confirm')?.at || '';
function dayBounds(day = today()) {
  const from = new Date(day + 'T00:00:00');
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}
export const useTodaysBookings = (enabled = true) => {
  const [bounds] = useState(() => dayBounds());
  return useApi(enabled ? '/bookings' : null, { ...bounds, limit: 50 });
};
export function BookingActivity({ upcoming, onOpen }) {
  const [tab, setTab] = useState('today');
  const now = useTodaysBookings(tab === 'today');
  const pending = useApi(tab === 'pending' ? '/bookings' : null, {
    status: 'Pending',
    limit: 8,
  });
  const confirmed = useCollection(
    tab === 'confirmed' ? '/bookings' : null,
    { status: 'Confirmed' },
    { max: 300 },
  );
  const source = {
    today: {
      ...now,
      rows: now.data?.items.filter((b) => b.status !== 'Cancelled').slice(0, 8),
      empty: 'No bookings today',
    },
    upcoming: { rows: upcoming, empty: 'Nothing scheduled ahead' },
    pending: {
      ...pending,
      rows: pending.data?.items,
      empty: 'No requests are waiting',
    },
    confirmed: {
      ...confirmed,
      rows: confirmed.data?.items
        .filter(confirmedAt)
        .sort((a, b) => confirmedAt(b).localeCompare(confirmedAt(a)))
        .slice(0, 8),
      empty: 'No recently confirmed bookings',
    },
  }[tab];
  return (
    <Panel
      title="Bookings"
      flush
      actions={more(
        tab === 'pending' ? '/bookings?view=requests' : '/bookings',
      )}
    >
      <div className="panel-tabs">
        <Tabs
          label="Booking activity"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'today', label: 'Today' },
            { id: 'upcoming', label: 'Upcoming' },
            { id: 'pending', label: 'Pending requests' },
            { id: 'confirmed', label: 'Recently confirmed' },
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
const activityIcons = [
  [/farmer|user/i, Users],
  [/booking/i, CalendarDays],
  [/job/i, ClipboardList],
  [/payment|invoice|expense|deposit/i, HandCoins],
  [/maintenance|repair/i, Wrench],
  [/equipment/i, Tractor],
  [/stock|part|fuel|inventory/i, Boxes],
];
export function RecentActivity({ activities }) {
  return (
    <Panel title="Recent activity" description="Latest changes by your team">
      {activities.length ? (
        <ul className="activity">
          {activities.map((a) => {
            const Icon =
              activityIcons.find(([match]) =>
                match.test(a.resource + ' ' + a.action),
              )?.[1] || ActivityIcon;
            return (
              <li key={a._id}>
                <span className="notice-icon">
                  <Icon size={15} />
                </span>
                <div>
                  <p>{describeActivity(a)}</p>
                  <small>
                    {a.actor?.name || 'System'} · {ago(a.createdAt)}
                  </small>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          title="No activity yet"
          description="Changes in your workspace will appear here."
          icon={ActivityIcon}
        />
      )}
    </Panel>
  );
}
function dueText(row) {
  if (row.dueAt)
    return new Date(row.dueAt) < new Date()
      ? `Overdue since ${date(row.dueAt)}`
      : `Due ${date(row.dueAt)}`;
  return row.issuedAt ? `Issued ${ago(row.issuedAt).toLowerCase()}` : '—';
}
export function Outstanding({ detailed }) {
  const invoices = useCollection('/operations/invoices');
  // Invoices carry only the farmer; the balances report adds the village.
  const farmers = useApi(detailed ? '/operations/reports' : null, {
    report: 'farmers',
    period: 'month',
    from: '2000-01-01',
    to: today(),
  });
  const villages = new Map((farmers.data || []).map((f) => [f._id, f.village]));
  const rows = invoices.data?.items
    .filter(isOpenInvoice)
    .sort((a, b) => outstanding(b) - outstanding(a))
    .slice(0, 6);
  const columns = [
    col('farmer.name', 'Farmer', null, {
      render: (r) => (
        <Link to={`/farmers/${r.farmer?._id}`}>
          {r.farmer?.name || 'Archived farmer'}
        </Link>
      ),
    }),
    ...(detailed
      ? [
          col('village', 'Village', null, {
            value: (r) => villages.get(r.farmer?._id),
          }),
        ]
      : []),
    col('outstanding', 'Outstanding', 'money', { value: outstanding }),
    col('due', 'Due', null, { value: dueText }),
    col('status', 'Status', 'badge'),
    col('collect', '', null, {
      value: () => '',
      render: (r) => (
        <Button size="sm" variant="outline" asChild>
          <Link to={`/billing?find=${r.number}&open=${r._id}`}>Collect</Link>
        </Button>
      ),
    }),
  ];
  return (
    <Panel
      title="Outstanding payments"
      description="Largest balances first"
      flush
      actions={more('/billing?status=open')}
    >
      {invoices.error ? (
        <ErrorState message={invoices.error} retry={invoices.reload} />
      ) : !rows ? (
        <Loading rows={4} />
      ) : (
        <SimpleTable
          columns={columns}
          rows={rows}
          empty={{
            title: 'Nothing is outstanding',
            description: 'Every issued invoice has been paid.',
            icon: HandCoins,
          }}
        />
      )}
    </Panel>
  );
}
export const performanceColumns = [
  col('machine', 'Machine'),
  col('invoicedPaise', 'Revenue billed', 'money'),
  col('hours', 'Hours', 'hours'),
  col('fuelPaise', 'Fuel', 'money'),
  col('upkeepPaise', 'Maintenance', 'money', {
    value: (r) => r.repairsPaise + r.partsPaise,
  }),
  col('utilizationPercent', 'Utilization', null, {
    align: 'right',
    render: (r) => `${number(r.utilizationPercent, 1)}%`,
  }),
];
export function Performance({ range }) {
  const { data, error, reload, loading } = useReport({
    report: 'machines',
    period: 'month',
    from: range.from,
    to: range.to,
  });
  const rows =
    data &&
    [...data]
      .sort((a, b) => b.invoicedPaise - a.invoicedPaise || b.hours - a.hours)
      .slice(0, 6);
  return (
    <Panel
      title="Equipment performance"
      description="Highest billed machines in the selected period"
      flush
      actions={more('/reports?report=machines', 'Full report')}
    >
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : !rows ? (
        <Loading rows={4} />
      ) : (
        <div className={`refreshable ${loading ? 'stale' : ''}`}>
          <SimpleTable
            columns={performanceColumns}
            rows={rows}
            empty={{
              title: 'No equipment yet',
              description: 'Add equipment to follow its revenue and costs.',
              icon: Tractor,
            }}
          />
        </div>
      )}
    </Panel>
  );
}
