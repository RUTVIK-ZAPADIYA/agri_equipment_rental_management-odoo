import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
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
          note: revenue.previous ? 'vs last period' : revenue.name,
          to: '/reports?report=revenue',
          change: <Change now={revenue.total} before={revenue.previous} />,
          spark: revenue.values,
        }
      : {
          label: 'Revenue received',
          value: money(stats.revenuePaise),
          note: 'All time',
          to: '/billing?tab=payments',
        },
    {
      label: 'Outstanding',
      value: money(stats.pendingPaymentsPaise),
      note: `${stats.pendingInvoiceCount} open ${stats.pendingInvoiceCount === 1 ? 'invoice' : 'invoices'}`,
      to: '/billing?status=open',
      permission: 'billing:write',
    },
    {
      label: 'Active jobs',
      value: stats.activeJobs,
      note: 'In progress now',
      to: '/bookings?status=In+Progress',
    },
    {
      label: 'Upcoming bookings',
      value: stats.upcomingBookings,
      note: 'Pending and confirmed',
      to: '/bookings',
    },
    {
      label: 'Free machines',
      value: number(stats.available),
      note: 'Ready to work',
      to: '/equipment?status=Available',
    },
    {
      label: 'Farmers',
      value: number(stats.farmers),
      note: 'Registered',
      to: '/farmers',
    },
  ];
  return (
    <section className="kpis" aria-label="Key figures">
      {cards.map((c) => {
        const open = !c.permission || can(c.permission);
        const Tag = open ? Link : 'div';
        return (
          <Tag key={c.label} {...(open ? { to: c.to } : {})} className="kpi">
            <span className="kpi-label">{c.label}</span>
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
