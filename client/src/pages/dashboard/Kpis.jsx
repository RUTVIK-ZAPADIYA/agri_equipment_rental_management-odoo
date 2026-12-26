import { Link } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  CircleCheck,
  ClipboardList,
  Gauge,
  HandCoins,
  IndianRupee,
  MapPin,
  Tractor,
  Users,
  Wrench,
} from 'lucide-react';
import { Sparkline } from '../../components/charts/Sparkline';
import { money, number } from '../../utils/format';
function Change({ now, before }) {
  // A comparison is shown only when there is a real earlier period to compare with.
  if (!before) return null;
  const change = ((now - before) / before) * 100;
  const Icon = change < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <span className={`change ${change < 0 ? 'down' : 'up'}`}>
      <Icon size={14} />
      {number(Math.abs(change), 1)}%
      <span className="sr-only">
        {' '}
        {change < 0 ? 'lower' : 'higher'} than the previous period
      </span>
    </span>
  );
}
export function Kpis({ stats, revenue, can }) {
  const cards = [
    revenue
      ? {
          label: 'Revenue received',
          value: money(revenue.total),
          note: revenue.previous ? 'vs previous period' : revenue.name,
          icon: IndianRupee,
          to: '/reports?report=revenue',
          change: <Change now={revenue.total} before={revenue.previous} />,
          spark: revenue.values,
        }
      : {
          label: 'Revenue received',
          value: money(stats.revenuePaise),
          note: 'All time',
          icon: IndianRupee,
          to: '/billing?tab=payments',
        },
    {
      label: 'Outstanding payments',
      value: money(stats.pendingPaymentsPaise),
      note: `${stats.pendingInvoiceCount} open ${stats.pendingInvoiceCount === 1 ? 'invoice' : 'invoices'}`,
      icon: HandCoins,
      to: '/billing?status=open',
      permission: 'billing:write',
    },
    {
      label: 'Active jobs',
      value: stats.activeJobs,
      note: 'In progress now',
      icon: ClipboardList,
      to: '/jobs?status=In+Progress',
      permission: 'jobs:work',
    },
    {
      label: 'Upcoming bookings',
      value: stats.upcomingBookings,
      note: 'Pending and confirmed',
      icon: CalendarDays,
      to: '/bookings',
    },
    {
      label: 'Fleet utilization',
      value: `${stats.utilizationPercent}%`,
      note: 'Share of fleet in use now',
      icon: Gauge,
      to: '/analytics',
      permission: 'accounts:write',
    },
    {
      label: 'Total equipment',
      value: number(stats.equipment),
      note: 'Registered machines',
      icon: Tractor,
      to: '/equipment',
    },
    {
      label: 'Available equipment',
      value: number(stats.available),
      note: 'Ready to work',
      icon: CircleCheck,
      to: '/equipment?status=Available',
    },
    {
      label: 'Equipment in use',
      value: number(stats.inUse),
      note: 'Working now',
      icon: Wrench,
      to: '/equipment?status=In+Use',
    },
    {
      label: 'Total farmers',
      value: number(stats.farmers),
      note: 'Registered',
      icon: Users,
      to: '/farmers',
    },
    {
      label: 'Total villages',
      value: number(stats.villages),
      note: 'In your service area',
      icon: MapPin,
      to: '/villages',
    },
  ];
  return (
    <section className="kpis" aria-label="Key figures">
      {cards.map((c) => {
        const open = !c.permission || can(c.permission);
        const Tag = open ? Link : 'div';
        return (
          <Tag key={c.label} {...(open ? { to: c.to } : {})} className="kpi">
            <span className="kpi-label">
              <c.icon size={15} />
              {c.label}
            </span>
            <strong>{c.value}</strong>
            <span className="kpi-note">
              {c.change}
              {c.note}
            </span>
            {c.spark && <Sparkline values={c.spark} />}
          </Tag>
        );
      })}
    </section>
  );
}
