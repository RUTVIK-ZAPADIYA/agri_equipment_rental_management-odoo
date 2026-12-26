import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleCheck, ClipboardList, PackageCheck, Route } from 'lucide-react';
import { useAuth } from '../store/auth';
import { useApi, useCollection } from '../hooks/useApi';
import { useAttention } from '../hooks/useAttention';
import { AttentionList } from '../components/shell/Notices';
import {
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
  Panel,
} from '../components/common';
import { SimpleTable } from '../components/table/DataTable';
import { col } from '../components/table/columns';
import { BookingSheet } from '../components/BookingSheet';
import { more, useTodaysBookings } from './dashboard/widgets';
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
      <Link to={`/jobs?find=${r.booking?.number}&open=${r._id}`}>
        {r.booking?.number || 'Job'}
      </Link>
    ),
  }),
  col('equipment.name', 'Machine'),
  col('employee.name', 'Operator'),
  col('startedAt', 'Started', 'datetime'),
  col('status', 'Status', 'badge'),
];
const toolColumns = [
  col('equipment.name', 'Tool'),
  col('farmer.name', 'Farmer'),
  col('dueAt', 'Due back', 'datetime'),
  col('amountPaise', 'Deposit', 'money'),
];
function List({ source, rows, empty, ...table }) {
  if (source.error)
    return <ErrorState message={source.error} retry={source.reload} />;
  if (!rows) return <Loading rows={3} />;
  return <SimpleTable rows={rows} empty={empty} {...table} />;
}
export function OperationsDashboard() {
  const can = useAuth((s) => s.can);
  const [booking, setBooking] = useState(null);
  const attention = useAttention();
  const today = useTodaysBookings(can('bookings:read'));
  const queue = useApi(can('dispatch:write') ? '/bookings' : null, {
    queue: 'true',
    limit: 8,
  });
  const jobs = useCollection(
    can('jobs:work') ? '/operations/jobs' : null,
    {},
    { max: 500 },
  );
  const tools = useCollection(
    can('billing:write') ? '/operations/deposits' : null,
    {},
    { max: 500 },
  );
  const waiting = attention.data?.filter((a) => a.count);
  const reload = () =>
    [attention, today, queue, jobs, tools].forEach((s) => s.reload());
  return (
    <>
      <PageHeader
        title="Operations dashboard"
        description="What needs attention, and what is happening in the field today."
      />
      <div className="widgets">
        <div className="widget small">
          <Panel title="Needs attention">
            {attention.error ? (
              <ErrorState message={attention.error} retry={attention.reload} />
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
        </div>
        {can('bookings:read') && (
          <div className="widget large">
            <Panel title="Today’s bookings" flush actions={more('/bookings')}>
              <List
                source={today}
                rows={today.data?.items}
                columns={bookingColumns}
                onOpen={setBooking}
                empty={{
                  title: 'No bookings today',
                  description: 'Bookings that run today are listed here.',
                }}
              />
            </Panel>
          </div>
        )}
        {can('jobs:work') && (
          <div className="widget">
            <Panel
              title="Jobs in the field"
              description="Running, or waiting for the farmer to confirm"
              flush
              actions={more('/jobs')}
            >
              <List
                source={jobs}
                rows={jobs.data?.items
                  .filter((j) =>
                    ['In Progress', 'Awaiting confirmation'].includes(j.status),
                  )
                  .slice(0, 8)}
                columns={jobColumns}
                empty={{
                  title: 'No jobs are running',
                  description:
                    'Started jobs appear here until the farmer confirms the work.',
                  icon: ClipboardList,
                }}
              />
            </Panel>
          </div>
        )}
        {can('dispatch:write') && (
          <div className="widget half">
            <Panel
              title="Waiting for a machine"
              description="Confirmed bookings, highest priority first"
              flush
              actions={more('/dispatch', 'Dispatch')}
            >
              <List
                source={queue}
                rows={queue.data?.items}
                columns={bookingColumns.slice(0, 4)}
                onOpen={setBooking}
                empty={{
                  title: 'Everything is allocated',
                  description:
                    'Confirmed bookings without a machine appear here.',
                  icon: Route,
                }}
              />
            </Panel>
          </div>
        )}
        {can('billing:write') && (
          <div className="widget half">
            <Panel title="Tools with farmers" flush actions={more('/tools')}>
              <List
                source={tools}
                rows={tools.data?.items
                  .filter((d) => d.status === 'Held')
                  .sort((a, b) =>
                    String(a.dueAt).localeCompare(String(b.dueAt)),
                  )
                  .slice(0, 8)}
                columns={toolColumns}
                empty={{
                  title: 'No tools are out',
                  description:
                    'Checked-out tools and their deposits are listed here.',
                  icon: PackageCheck,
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
          onSaved={reload}
        />
      )}
    </>
  );
}
