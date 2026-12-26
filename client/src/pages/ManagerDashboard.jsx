import { Link } from 'react-router-dom';
import {
  CalendarDays,
  CircleCheck,
  ClipboardCheck,
  ClipboardList,
  HardHat,
  Inbox,
  Route,
  TriangleAlert,
} from 'lucide-react';
import { AttentionList } from '../components/shell/Notices';
import { EmptyState, Panel } from '../components/common';
import { SimpleTable } from '../components/table/DataTable';
import { col } from '../components/table/columns';
import { Button } from '../components/ui/button';
import { useAttention } from '../hooks/useAttention';
import { useBookingSheet } from '../hooks/useBookingSheet';
import { Figures, PortalPage } from './portalParts';
import { more } from './dashboard/widgets';
const figures = [
  ['todaysBookings', 'Today', '/bookings?view=calendar'],
  ['pendingRequests', 'Requests', '/bookings?view=requests'],
  ['confirmedBookings', 'Confirmed', '/bookings?status=Confirmed'],
  ['pendingDispatch', 'Without machine', '/bookings?view=queue'],
  ['delayedJobs', 'Running late', '/dispatch', true],
  ['activeOperators', 'Operators at work', '/bookings?status=In+Progress'],
  ['upcomingJobs', 'Planned work', '/dispatch'],
  ['availableEquipment', 'Free machines', '/equipment?status=Available'],
  ['equipmentInUse', 'Machines in use', '/equipment?status=In+Use'],
  ['equipmentDown', 'Under repair', '/maintenance', true],
].map(([key, label, to, alert]) => ({ key, label, to, alert }));
const bookingColumns = [
  col('number', 'Booking'),
  col('farmer.name', 'Farmer'),
  col('service.name', 'Service'),
  col('startAt', 'Start', 'datetime'),
  col('status', 'Status', 'badge'),
];
const jobColumns = [
  col('booking.number', 'Booking'),
  col('employee.name', 'Operator'),
  col('equipment.name', 'Machine'),
  col('booking.startAt', 'Planned start', 'datetime'),
  col('status', 'Status', 'badge'),
];
function JobPanel({ title, rows, empty, size = 'half', icon, onOpen, to }) {
  return (
    <div className={`widget ${size}`}>
      <Panel title={title} flush actions={more(to)}>
        <SimpleTable
          rows={rows}
          columns={jobColumns}
          onOpen={(r) => onOpen(r.booking)}
          empty={{ title: empty, description: 'Nothing needs you here.', icon }}
        />
      </Panel>
    </div>
  );
}
export function ManagerDashboard() {
  const attention = useAttention();
  // The dashboard refreshes itself; only the counts need asking again.
  const [open, sheet] = useBookingSheet(attention.reload);
  const waiting = attention.data?.filter((a) => a.count);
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
      {({ data: { counts, lists } }) => (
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
            {lists.delayedJobs?.length > 0 && (
              <JobPanel
                size=""
                title="Running late"
                to="/dispatch"
                onOpen={open}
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
                title="Work to check"
                to="/bookings?view=check"
                onOpen={open}
                rows={lists.verification}
                empty="Nothing to check"
                icon={ClipboardCheck}
              />
            )}
            {lists.activeJobs && (
              <JobPanel
                title="In the field now"
                to="/bookings?status=In+Progress"
                onOpen={open}
                rows={lists.activeJobs}
                empty="No work is running"
                icon={HardHat}
              />
            )}
            {lists.upcomingJobs && (
              <JobPanel
                title="Planned work"
                to="/dispatch"
                onOpen={open}
                rows={lists.upcomingJobs}
                empty="Nothing is planned"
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
          {sheet}
        </>
      )}
    </PortalPage>
  );
}
