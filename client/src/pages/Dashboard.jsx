import { useEffect, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { useApi, useReport } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { useAttention } from '../hooks/useAttention';
import { useLive } from '../hooks/useLive';
import { AttentionList } from '../components/shell/Notices';
import {
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
  Panel,
} from '../components/common';
import { DateRange, rangeName, useDateRange } from '../components/DateRange';
import { BookingSheet } from '../components/BookingSheet';
import { Kpis } from './dashboard/Kpis';
import {
  BookingActivity,
  Fleet,
  Outstanding,
  RecentActivity,
  Revenue,
  RevenueTrend,
} from './dashboard/widgets';
import { daysBetween, fillPeriods, previousRange } from '../utils/period';
function Attention() {
  const { data, error, reload } = useAttention();
  const waiting = data?.filter((a) => a.count);
  return (
    <Panel title="Needs attention">
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : !waiting ? (
        <Loading rows={3} />
      ) : waiting.length ? (
        <AttentionList items={waiting} />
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
const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12
    ? 'Good morning'
    : hour < 17
      ? 'Good afternoon'
      : 'Good evening';
};
const total = (rows) => rows?.reduce((sum, r) => sum + r.receivedPaise, 0);
export function Dashboard() {
  const user = useAuth((s) => s.user);
  const can = useAuth((s) => s.can);
  const accounts = can('accounts:write');
  const [range, setRange] = useDateRange('month');
  const [booking, setBooking] = useState(null);
  const { data, error, reload } = useApi('/dashboard');
  const period = daysBetween(range.from, range.to) > 62 ? 'month' : 'day';
  const report = (dates) => ({
    report: 'revenue',
    period,
    from: dates.from,
    to: dates.to,
  });
  const current = useReport(accounts ? report(range) : null);
  const previous = useReport(accounts ? report(previousRange(range)) : null);
  useLive(reload);
  useEffect(() => {
    const refresh = setInterval(() => {
      if (!document.hidden) reload();
    }, 60000);
    return () => clearInterval(refresh);
  }, [reload]);
  if (!data)
    return error ? (
      <ErrorState message={error} retry={reload} />
    ) : (
      <Loading rows={8} />
    );
  const revenue = current.data && {
    total: total(current.data),
    // Compare only once both periods have arrived.
    previous:
      current.loading || previous.loading ? undefined : total(previous.data),
    name: rangeName(current.params),
    values: fillPeriods(current.data, current.params.period, current.params, {
      receivedPaise: 0,
    }).map((r) => r.receivedPaise),
  };
  return (
    <>
      <PageHeader
        title={`${greeting()}, ${user.name.split(' ')[0]}.`}
        description="Here’s your business overview for today."
      >
        {accounts && <DateRange value={range} onChange={setRange} />}
      </PageHeader>
      <Kpis stats={data.stats} revenue={revenue} can={can} />
      <div className="widgets">
        <div className="widget small">
          <Attention />
        </div>
        <div className="widget large">
          <BookingActivity upcoming={data.upcoming} onOpen={setBooking} />
        </div>
        <div className="widget large">
          {accounts ? (
            <Revenue range={range} />
          ) : (
            <RevenueTrend trend={data.trend} />
          )}
        </div>
        <div className="widget small">
          <Fleet {...data} />
        </div>
        {can('billing:write') && (
          <div className="widget large">
            <Outstanding detailed={accounts} />
          </div>
        )}
        <div className="widget small">
          <RecentActivity activities={data.activities} />
        </div>
      </div>
      {booking && (
        <BookingSheet
          booking={booking}
          onClose={() => setBooking(null)}
          onSaved={reload}
        />
      )}
    </>
  );
}
