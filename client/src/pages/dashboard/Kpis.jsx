import { Link } from 'react-router-dom';
import { money, number, plural } from '../../utils/format';
/** How the business stands right now. Money over time is in the revenue chart. */
export function Kpis({ stats, can }) {
  const cards = [
    {
      label: 'Outstanding',
      value: money(stats.pendingPaymentsPaise),
      note: plural(stats.pendingInvoiceCount, 'open invoice'),
      to: '/billing?status=open',
      permission: 'billing:write',
    },
    {
      label: 'Active jobs',
      value: number(stats.activeJobs),
      note: 'In progress now',
      to: '/bookings?status=In+Progress',
      permission: 'bookings:read',
    },
    {
      label: 'Upcoming bookings',
      value: number(stats.upcomingBookings),
      note: 'Pending and confirmed',
      to: '/bookings',
      permission: 'bookings:read',
    },
    {
      label: 'Free machines',
      value: number(stats.available),
      note: `of ${number(stats.equipment)} in the fleet`,
      to: '/equipment?status=Available',
      permission: 'equipment:read',
    },
  ];
  return (
    <section className="kpis" aria-label="Key figures">
      {cards.map((c) => {
        const open = can(c.permission);
        const Tag = open ? Link : 'div';
        return (
          <Tag key={c.label} {...(open ? { to: c.to } : {})} className="kpi">
            <span className="kpi-label">{c.label}</span>
            <strong>{c.value}</strong>
            <span className="kpi-note">{c.note}</span>
          </Tag>
        );
      })}
    </section>
  );
}
