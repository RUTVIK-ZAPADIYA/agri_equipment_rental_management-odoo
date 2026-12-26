import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  CircleCheck,
  ClipboardCheck,
  ClipboardList,
  HardHat,
  Inbox,
  Route,
  TimerOff,
  Tractor,
  TriangleAlert,
  Wrench,
} from 'lucide-react';
import { AttentionList } from '../components/shell/Notices';
import { BookingSheet } from '../components/BookingSheet';
import { EmptyState, Panel } from '../components/common';
import { SimpleTable } from '../components/table/DataTable';
import { col } from '../components/table/columns';
import { Button } from '../components/ui/button';
import { api } from '../services/api';
import { useAttention } from '../hooks/useAttention';
import { useToasts } from '../store/toasts';
import { errorMessage } from '../utils/format';
import { useApi } from '../hooks/useApi';
import { useLive } from '../hooks/useLive';
import { useBookingSheet } from './Automation';
import { Figures, PortalPage } from './portalParts';
import { more } from './dashboard/widgets';
const figures = [
  ['todaysBookings', 'Today’s bookings', '/bookings', CalendarDays],
  ['pendingRequests', 'Pending requests', '/bookings?view=requests', Inbox],
  [
    'confirmedBookings',
    'Confirmed bookings',
    '/bookings?status=Confirmed',
    CircleCheck,
  ],
  ['pendingDispatch', 'Pending dispatch', '/bookings?view=queue', Route],
  ['delayedJobs', 'Delayed jobs', '/jobs', TimerOff, true],
  ['activeOperators', 'Active operators', '/jobs?status=In+Progress', HardHat],
  ['upcomingJobs', 'Upcoming jobs', '/jobs?status=Scheduled', ClipboardList],
  [
    'availableEquipment',
    'Available equipment',
    '/equipment?status=Available',
    Tractor,
  ],
  ['equipmentInUse', 'Equipment in use', '/equipment?status=In+Use', Tractor],
  ['equipmentDown', 'Under repair or down', '/maintenance', Wrench, true],
].map(([key, label, to, icon, alert]) => ({ key, label, to, icon, alert }));
const bookingColumns = [
  col('number', 'Booking'),
  col('farmer.name', 'Farmer'),
  col('service.name', 'Service'),
  col('startAt', 'Start', 'datetime'),
  col('status', 'Status', 'badge'),
];
const jobColumns = [
  col('booking.number', 'Booking', null, {
    render: (r) => (
      <Link
        className="text-link"
        to={`/jobs?find=${r.booking.number}&open=${r._id}`}
      >
        {r.booking.number}
      </Link>
    ),
  }),
  col('employee.name', 'Operator'),
  col('equipment.name', 'Machine'),
  col('booking.startAt', 'Planned start', 'datetime'),
  col('status', 'Status', 'badge'),
];
function JobPanel({ title, rows, empty, size = 'half', icon }) {
  return (
    <div className={`widget ${size}`}>
      <Panel title={title} flush actions={more('/jobs')}>
        <SimpleTable
          rows={rows}
          columns={jobColumns}
          empty={{ title: empty, description: 'Nothing needs you here.', icon }}
        />
      </Panel>
    </div>
  );
}
/** The automatic queue, with the reason each request is still open. */
function QueuePanel() {
  const { data, reload } = useApi('/automation/queue');
  const [open, sheet] = useBookingSheet(reload);
  useLive(reload);
  if (!data) return null;
  const rows = [...data.attention, ...data.waiting].slice(0, 8);
  return (
    <div className="widget half">
      <Panel
        title="Automatic queue"
        description={`${data.attention.length} need a decision, ${data.total} waiting for resources`}
        flush
        actions={more('/automation')}
      >
        <SimpleTable
          rows={rows}
          columns={[
            ...bookingColumns.slice(0, 2),
            col('startAt', 'Wanted for', 'datetime'),
            col('queue.reason', 'Why it waits'),
          ]}
          onOpen={open}
          empty={{
            icon: CircleCheck,
            title: 'Every request is placed',
            description: 'Requests that cannot be served yet show here.',
          }}
        />
      </Panel>
      {sheet}
    </div>
  );
}
export function ManagerDashboard() {
  const [booking, setBooking] = useState(null);
  const attention = useAttention();
  const toast = useToasts((s) => s.add);
  const waiting = attention.data?.filter((a) => a.count);
  // Dashboard rows are short summaries; the sheet needs the whole booking.
  const open = async (row) => {
    try {
      const { data } = await api.get('/bookings', {
        params: { farmer: row.farmer?._id, limit: 100 },
      });
      const full = data.data.items.find((b) => b._id === row._id);
      if (full) setBooking(full);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };
  return (
    <PortalPage
      path="/portal/manager"
      title="Operations today"
      description="Bookings, machines and people that need a decision."
      actions={() => (
        <Button asChild>
          <Link to="/dispatch">
            <Route size={16} />
            Open dispatch board
          </Link>
        </Button>
      )}
    >
      {({ data: { counts, lists }, reload }) => (
        <>
          <Figures items={figures} counts={counts} />
          <div className="widgets">
            <div className="widget small">
              <Panel title="Operational alerts">
                {waiting?.length ? (
                  <AttentionList items={waiting} />
                ) : (
                  <EmptyState
                    icon={CircleCheck}
                    title="No alerts"
                    description="Requests, breakdowns and approvals show here."
                  />
                )}
              </Panel>
            </div>
            {lists.requests && (
              <div className="widget large">
                <Panel
                  title="Pending rental requests"
                  flush
                  actions={more('/bookings?view=requests')}
                >
                  <SimpleTable
                    rows={lists.requests}
                    columns={bookingColumns.slice(0, 4)}
                    onOpen={open}
                    empty={{
                      icon: Inbox,
                      title: 'No requests are waiting',
                      description: 'New requests appear here.',
                    }}
                  />
                </Panel>
              </div>
            )}
            <QueuePanel />
            {lists.delayedJobs?.length > 0 && (
              <JobPanel
                size=""
                title="Delayed jobs"
                rows={lists.delayedJobs}
                icon={TriangleAlert}
              />
            )}
            {lists.dispatch && (
              <div className="widget half">
                <Panel
                  title="Waiting for a machine"
                  description="Highest priority first"
                  flush
                  actions={more('/dispatch', 'Dispatch')}
                >
                  <SimpleTable
                    rows={lists.dispatch}
                    columns={bookingColumns.slice(0, 4)}
                    onOpen={open}
                    empty={{
                      icon: Route,
                      title: 'Everything is allocated',
                      description: 'Confirmed bookings without a machine.',
                    }}
                  />
                </Panel>
              </div>
            )}
            {lists.verification && (
              <JobPanel
                title="Jobs to verify"
                rows={lists.verification}
                empty="Nothing to verify"
                icon={ClipboardCheck}
              />
            )}
            {lists.activeJobs && (
              <JobPanel
                title="In the field now"
                rows={lists.activeJobs}
                empty="No jobs are running"
                icon={HardHat}
              />
            )}
            {lists.upcomingJobs && (
              <JobPanel
                title="Upcoming jobs"
                rows={lists.upcomingJobs}
                empty="No jobs are scheduled"
                icon={ClipboardList}
              />
            )}
            {lists.todaysBookings && (
              <div className="widget">
                <Panel
                  title="Today’s bookings"
                  flush
                  actions={more('/bookings')}
                >
                  <SimpleTable
                    rows={lists.todaysBookings}
                    columns={bookingColumns}
                    onOpen={open}
                    empty={{
                      icon: CalendarDays,
                      title: 'No bookings today',
                      description: 'Bookings that run today are listed here.',
                    }}
                  />
                </Panel>
              </div>
            )}
          </div>
          {booking && (
            <BookingSheet
              booking={booking}
              onClose={() => setBooking(null)}
              onSaved={() => {
                reload();
                attention.reload();
              }}
            />
          )}
        </>
      )}
    </PortalPage>
  );
}
