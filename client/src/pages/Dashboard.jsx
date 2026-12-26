import { useEffect, useState } from 'react';
import { motion, MotionConfig } from 'framer-motion';
import { ArrowDown, ArrowUp, SlidersHorizontal } from 'lucide-react';
import { useApi, useReport } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { useFinancialYear, usePreferences } from '../store/preferences';
import { ErrorState, Loading, PageHeader } from '../components/common';
import { Button } from '../components/ui/button';
import { Sheet } from '../components/ui/sheet';
import { DateRange, rangeName, useDateRange } from '../components/DateRange';
import { BookingSheet } from '../components/BookingSheet';
import { Kpis } from './dashboard/Kpis';
import {
  BookingActivity,
  Fleet,
  Outstanding,
  Performance,
  RecentActivity,
  Revenue,
  RevenueTrend,
} from './dashboard/widgets';
import { daysBetween, fillPeriods, previousRange } from '../utils/period';
const widgets = [
  { id: 'revenue', label: 'Revenue', size: 'large' },
  { id: 'fleet', label: 'Fleet status', size: 'small' },
  { id: 'bookings', label: 'Bookings', size: 'large' },
  { id: 'activity', label: 'Recent activity', size: 'small' },
  {
    id: 'outstanding',
    label: 'Outstanding payments',
    size: 'half',
    permission: 'billing:write',
  },
  {
    id: 'performance',
    label: 'Equipment performance',
    size: 'half',
    permission: 'accounts:write',
  },
];
function arrange({ order, hidden }, can) {
  const known = widgets.filter((w) => !w.permission || can(w.permission));
  const place = (w) =>
    order.includes(w.id)
      ? order.indexOf(w.id)
      : order.length + widgets.indexOf(w);
  return known
    .sort((a, b) => place(a) - place(b))
    .map((w) => ({ ...w, hidden: hidden.includes(w.id) }));
}
function Customize({ items, onClose }) {
  const set = usePreferences((s) => s.set);
  const save = (list) =>
    set({
      dashboard: {
        order: list.map((w) => w.id),
        hidden: list.filter((w) => w.hidden).map((w) => w.id),
      },
    });
  const move = (from, to) => {
    const next = [...items];
    next.splice(to, 0, next.splice(from, 1)[0]);
    save(next);
  };
  return (
    <Sheet
      title="Customize dashboard"
      description="Choose what you see and in which order. Saved in this browser."
      onClose={onClose}
      footer={
        <Button
          variant="outline"
          onClick={() => set({ dashboard: { order: [], hidden: [] } })}
        >
          Restore default layout
        </Button>
      }
    >
      <MotionConfig reducedMotion="user">
        <ul className="arrange">
          {items.map((w, i) => (
            <motion.li
              key={w.id}
              layout="position"
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            >
              <label>
                <input
                  type="checkbox"
                  checked={!w.hidden}
                  onChange={() =>
                    save(
                      items.map((x) =>
                        x === w ? { ...x, hidden: !x.hidden } : x,
                      ),
                    )
                  }
                />
                {w.label}
              </label>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Move ${w.label} up`}
                disabled={!i}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp size={16} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Move ${w.label} down`}
                disabled={i === items.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown size={16} />
              </button>
            </motion.li>
          ))}
        </ul>
      </MotionConfig>
    </Sheet>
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
  const financial = useFinancialYear();
  const [range, setRange] = useDateRange('month');
  const [customize, setCustomize] = useState(false);
  const [booking, setBooking] = useState(null);
  const layout = arrange(
    usePreferences((s) => s.dashboard),
    can,
  );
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
  useEffect(() => {
    const refresh = setInterval(() => {
      if (!document.hidden) reload();
    }, 30000);
    return () => clearInterval(refresh);
  }, [reload]);
  if (!data)
    return error ? (
      <ErrorState message={error} retry={reload} />
    ) : (
      <Loading rows={8} />
    );
  const content = {
    revenue: () =>
      accounts ? (
        <Revenue range={range} />
      ) : (
        <RevenueTrend trend={data.trend} />
      ),
    fleet: () => <Fleet {...data} />,
    bookings: () => (
      <BookingActivity upcoming={data.upcoming} onOpen={setBooking} />
    ),
    activity: () => <RecentActivity activities={data.activities} />,
    outstanding: () => <Outstanding detailed={accounts} />,
    performance: () => <Performance range={range} />,
  };
  const revenue = current.data && {
    total: total(current.data),
    // Compare only once both periods have arrived.
    previous:
      current.loading || previous.loading ? undefined : total(previous.data),
    name: rangeName(current.params, financial),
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
        <Button
          variant="outline"
          size="icon"
          aria-label="Customize dashboard"
          title="Customize dashboard"
          onClick={() => setCustomize(true)}
        >
          <SlidersHorizontal size={16} />
        </Button>
      </PageHeader>
      <Kpis stats={data.stats} revenue={revenue} can={can} />
      <div className="widgets">
        {layout
          .filter((w) => !w.hidden)
          .map((w, i) => (
            <div key={w.id} className={`widget ${w.size}`} style={{ '--i': i }}>
              {content[w.id]()}
            </div>
          ))}
      </div>
      {customize && (
        <Customize items={layout} onClose={() => setCustomize(false)} />
      )}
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
