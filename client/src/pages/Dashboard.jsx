import { Link } from 'react-router-dom';
import {
  Users,
  MapPin,
  Tractor,
  CircleCheck,
  Wrench,
  CalendarDays,
  Activity,
  ArrowUpRight,
  IndianRupee,
  Clock3,
  Plus,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { money, datetime } from '../utils/format';
import { Button } from '../components/ui/button';
import { Loading, ErrorState, EmptyState, Badge } from '../components/common';
export function Dashboard() {
  const { data, loading, error, reload } = useApi('/dashboard');
  const user = useAuth((s) => s.user);
  const can = useAuth((s) => s.can);
  if (loading && !data) return <Loading rows={8} />;
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return null;
  const s = data.stats;
  const cards = [
    ['Total farmers', s.farmers, Users, 'Across your service area', '/farmers'],
    [
      'Total villages',
      s.villages,
      MapPin,
      'Connected communities',
      '/villages',
    ],
    [
      'Total equipment',
      s.equipment,
      Tractor,
      'In your registered fleet',
      '/equipment',
    ],
    [
      'Available equipment',
      s.available,
      CircleCheck,
      'Ready for the next job',
      '/equipment',
    ],
    ['Equipment in use', s.inUse, Wrench, 'Working in the field', '/equipment'],
    [
      'Upcoming bookings',
      s.upcomingBookings,
      CalendarDays,
      'Pending and confirmed',
      '/bookings',
    ],
    ['Active jobs', s.activeJobs, Activity, 'Execution in progress', null],
    [
      'Pending payments',
      money(s.pendingPaymentsPaise),
      Clock3,
      `${s.pendingInvoiceCount} outstanding invoices`,
      null,
    ],
  ];
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR BUSINESS AT A GLANCE</div>
          <h1>
            Welcome back, {user.name.split(' ')[0]}
            <span className="heading-dot">.</span>
          </h1>
          <p>Here’s what’s happening across your rental business today.</p>
        </div>
        <div className="date-chip">
          <CalendarDays size={16} />
          {new Date().toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}
        </div>
      </div>
      <div className="dashboard-banner">
        <div>
          <span className="banner-tag">
            <span />
            LIVE WORKSPACE
          </span>
          <h2>Good planning. Better harvests.</h2>
          <p>Your farmers, fleet, and fieldwork. All in one place.</p>
          {can('farmers:write') && (
            <Button variant="outline" asChild>
              <Link to="/farmers">
                <Plus size={16} />
                Manage farmers
              </Link>
            </Button>
          )}
        </div>
        <div className="banner-art" aria-hidden="true">
          <Tractor strokeWidth={1} />
          <div className="field-lines" />
        </div>
      </div>
      <div className="stats-grid">
        {cards.map(([title, value, Icon, note, path]) => (
          <div className="stat-card" key={title}>
            <div className="stat-top">
              <span>{title}</span>
              <span className="stat-icon">
                <Icon size={17} />
              </span>
            </div>
            <strong>{value}</strong>
            <div className="stat-bottom">
              <span>{note}</span>
              {path && (
                <Link aria-label={`View ${title.toLowerCase()}`} to={path}>
                  <ArrowUpRight size={16} />
                </Link>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="dashboard-columns">
        <section className="panel revenue-panel">
          <div className="section-heading">
            <div>
              <h2>Revenue overview</h2>
              <p>Payments received · last six months</p>
            </div>
            <span className="subtle-icon">
              <IndianRupee size={19} />
            </span>
          </div>
          <div className="revenue-total">
            {money(s.revenuePaise)}
            <span>Total collected · all time</span>
          </div>
          {data.trend.length ? (
            <div className="chart-wrap">
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart
                  data={data.trend.map((r) => ({
                    month: r._id,
                    revenue: r.amountPaise / 100,
                  }))}
                  margin={{ left: 0, right: 15, top: 15, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e8ede9"
                  />
                  <XAxis
                    dataKey="month"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#7c877f' }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#7c877f' }}
                    tickFormatter={(v) => `₹${v >= 1000 ? `${v / 1000}k` : v}`}
                  />
                  <Tooltip formatter={(v) => money(v * 100)} />
                  <Area
                    dataKey="revenue"
                    stroke="#28734f"
                    fill="#e0efe5"
                    strokeWidth={2.5}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              title="Revenue will grow here"
              description="Recorded payments will appear in your revenue chart."
            />
          )}
        </section>
        <section className="panel fleet-panel">
          <div className="section-heading">
            <div>
              <h2>Fleet availability</h2>
              <p>Live operational status</p>
            </div>
            <Tractor size={20} />
          </div>
          <div className="fleet-total">
            <strong>
              {s.available}
              <span> / {s.equipment}</span>
            </strong>
            <span>equipment ready to work</span>
          </div>
          <div className="fleet-bar">
            {data.equipmentStatus.map((item) => (
              <div
                key={item._id}
                className={`fleet-segment ${item._id.toLowerCase().replaceAll(' ', '-')}`}
                style={{
                  width: `${(item.count / Math.max(s.equipment, 1)) * 100}%`,
                }}
                title={`${item._id}: ${item.count}`}
              />
            ))}
          </div>
          <div className="fleet-legend">
            {[
              'Available',
              'Reserved',
              'In Use',
              'Under Maintenance',
              'Out of Service',
            ].map((status) => (
              <div key={status}>
                <span>
                  <i className={status.toLowerCase().replaceAll(' ', '-')} />
                  {status}
                </span>
                <strong>
                  {data.equipmentStatus.find((i) => i._id === status)?.count ||
                    0}
                </strong>
              </div>
            ))}
          </div>
          <Link className="panel-link" to="/equipment">
            View all equipment
            <ArrowUpRight size={16} />
          </Link>
        </section>
      </div>
      <div className="dashboard-columns lower">
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>Upcoming bookings</h2>
              <p>Your next planned services</p>
            </div>
            <Link className="text-link" to="/bookings">
              View all
              <ArrowUpRight size={14} />
            </Link>
          </div>
          {data.upcoming.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Farmer</th>
                    <th>Service</th>
                    <th>Scheduled</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.upcoming.map((b) => (
                    <tr key={b._id}>
                      <td className="primary-cell">
                        <Link to={`/farmers/${b.farmer?._id}`}>
                          {b.farmer?.name || 'Archived farmer'}
                        </Link>
                      </td>
                      <td>{b.service?.name}</td>
                      <td>{datetime(b.startAt)}</td>
                      <td>
                        <Badge>{b.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="A clear schedule ahead"
              description="Create a booking from a rental service to plan your next job."
              action={
                <Button variant="outline" size="sm" asChild>
                  <Link to="/rental-services">Explore services</Link>
                </Button>
              }
            />
          )}
        </section>
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>Recent activity</h2>
              <p>The latest updates in your workspace</p>
            </div>
            <Activity size={19} />
          </div>
          <div className="activity-list">
            {data.activities.length ? (
              data.activities.map((a) => (
                <div key={a._id} className="activity-item">
                  <span className="activity-dot" />
                  <div>
                    <p>{a.summary}</p>
                    <small>
                      {a.actor?.name || 'System'} · {datetime(a.createdAt)}
                    </small>
                  </div>
                </div>
              ))
            ) : (
              <EmptyState
                title="No activity yet"
                description="Changes in your workspace will appear here."
              />
            )}
          </div>
        </section>
      </div>
    </>
  );
}
