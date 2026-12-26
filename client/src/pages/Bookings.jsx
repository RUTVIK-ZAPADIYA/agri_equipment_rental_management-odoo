import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  CircleCheck,
  ClipboardCheck,
  Inbox,
  Plus,
  Rows3,
  Route,
} from 'lucide-react';
import { col } from '../components/table/columns';
import { DataTable } from '../components/table/DataTable';
import { PageHeader } from '../components/common';
import { Button } from '../components/ui/button';
import { Tabs } from '../components/ui/tabs';
import { ActionForm } from '../components/ActionForm';
import { BookingForm } from '../components/BookingForm';
import { BookingSheet } from '../components/BookingSheet';
import { BookingCalendar } from '../components/BookingCalendar';
import {
  allocationOf,
  bookingActions,
  bookingStatuses,
  priorities,
  progressOf,
} from '../modules/bookings';
import { useAuth } from '../store/auth';
import { api } from '../services/api';
import { money, plural } from '../utils/format';
const dayStart = (day, add = 0) => {
  const at = new Date(day + 'T00:00:00');
  at.setDate(at.getDate() + add);
  return at.toISOString();
};
const columns = [
  col('number', 'Booking'),
  col('farmer.name', 'Farmer'),
  col('service.name', 'Service'),
  col('startAt', 'Start', 'datetime'),
  col('endAt', 'End', 'datetime', { optional: true }),
  col('agreedRatePaise', 'Agreed rate', 'money', {
    optional: true,
    render: (b) => `${money(b.agreedRatePaise)} / ${b.rateUnit.toLowerCase()}`,
  }),
  col('quantity', 'Booked for', null, {
    align: 'right',
    render: (b) => plural(b.quantity, b.rateUnit.toLowerCase()),
  }),
  col('status', 'Status', 'badge', { value: progressOf }),
  col('allocated', 'Machine', null, {
    value: allocationOf,
  }),
  col('source', 'Source', null, { optional: true }),
  col('priority', 'Priority', null, {
    optional: true,
    value: (b) => b.priority ?? 2,
    render: (b) => priorities[b.priority ?? 2],
  }),
  col('season', 'Season', null, { optional: true }),
  col('groupReference', 'Group', null, { optional: true }),
  col('field.identifier', 'Field', null, { optional: true }),
];
const statusFilter = {
  key: 'status',
  label: 'Statuses',
  quick: true,
  options: bookingStatuses,
  toParams: (status) => ({ status }),
};
const shared = [
  {
    key: 'dates',
    label: 'Booking dates',
    type: 'range',
    quick: true,
    toParams: ({ from, to }) => ({
      ...(from ? { from: dayStart(from) } : {}),
      ...(to ? { to: dayStart(to, 1) } : {}),
    }),
  },
  {
    key: 'farmer',
    label: 'Farmer',
    type: 'reference',
    resource: 'farmers',
    toParams: (farmer) => ({ farmer }),
  },
  {
    key: 'service',
    label: 'Service',
    type: 'reference',
    resource: 'rental-services',
    value: (b) => b.service?._id,
  },
  {
    key: 'source',
    label: 'Request source',
    options: ['Phone', 'Missed call', 'WhatsApp', 'Walk-in', 'Website'],
    value: (b) => b.source,
  },
  {
    key: 'priority',
    label: 'Priority',
    options: Object.entries(priorities),
    value: (b) => b.priority ?? 2,
  },
  { key: 'season', label: 'Season', type: 'text', value: (b) => b.season },
  {
    key: 'groupReference',
    label: 'Group',
    type: 'text',
    value: (b) => b.groupReference,
  },
];
const allFilters = [statusFilter, ...shared];
const views = {
  all: {
    label: 'All bookings',
    icon: Rows3,
    title: 'Bookings',
    description: 'Agreed services, schedules and prices.',
    filters: allFilters,
  },
  requests: {
    label: 'Rental requests',
    icon: Inbox,
    title: 'Rental requests',
    description: 'New requests waiting to be confirmed as bookings.',
    filters: shared,
    params: { status: 'Pending' },
    empty: {
      title: 'No requests are waiting',
      description: 'New bookings start here until someone confirms them.',
    },
  },
  queue: {
    label: 'Waiting for machine',
    icon: Route,
    title: 'Waiting for a machine',
    description:
      'Confirmed bookings in dispatch order: priority, then start time.',
    filters: shared,
    params: { queue: 'true' },
    empty: {
      title: 'Everything is allocated',
      description: 'Confirmed bookings without a machine appear here.',
    },
  },
  check: {
    label: 'Work to check',
    icon: ClipboardCheck,
    permission: 'jobs:verify',
    title: 'Work to check',
    description:
      'Finished work that someone checks before the invoice is issued.',
    filters: shared,
    params: { work: 'Awaiting verification' },
    empty: {
      title: 'Nothing to check',
      description: 'Work that needs a second look before billing appears here.',
    },
  },
  calendar: {
    label: 'Calendar',
    icon: CalendarDays,
    title: 'Booking calendar',
    description: 'Bookings by the day they start.',
  },
};
export function Bookings() {
  const [params, setParams] = useSearchParams();
  const can = useAuth((s) => s.can);
  const canWrite = can('bookings:write');
  const [open, setOpen] = useState(null);
  const [action, setAction] = useState(null);
  const [creating, setCreating] = useState(false);
  const [revision, setRevision] = useState(0);
  const allowed = Object.entries(views).filter(
    ([, v]) => !v.permission || can(v.permission),
  );
  const id = allowed.some(([key]) => key === params.get('view'))
    ? params.get('view')
    : 'all';
  const view = views[id];
  const group = params.get('group');
  const refresh = () => setRevision((r) => r + 1);
  const isNew = canWrite && params.get('new') === '1';
  const add = (
    <Button onClick={() => setCreating(true)}>
      <Plus size={16} />
      New booking
    </Button>
  );
  return (
    <>
      <PageHeader title={view.title} description={view.description}>
        {canWrite && add}
      </PageHeader>
      <div className="page-tabs">
        <Tabs
          label="Booking views"
          items={allowed.map(([key, v]) => ({
            id: key,
            label: v.label,
            icon: v.icon,
          }))}
          value={id}
          onChange={(next) => setParams(next === 'all' ? {} : { view: next })}
        />
      </div>
      {id === 'calendar' ? (
        <BookingCalendar onOpen={setOpen} revision={revision} />
      ) : (
        <DataTable
          key={id + group + params.get('find') + params.get('status')}
          id={'bookings-' + id}
          endpoint="/bookings"
          params={view.params}
          columns={columns}
          filters={view.filters}
          initial={
            group
              ? { groupReference: group }
              : params.get('status')
                ? { status: params.get('status') }
                : undefined
          }
          find={params.get('find') || ''}
          openId={params.get('open')}
          searchLabel="Search booking, farmer or service…"
          onOpen={setOpen}
          revision={revision}
          rowActions={(b) =>
            bookingActions(b, can).map((a) => ({
              ...a,
              onSelect: () => setAction(a.action),
            }))
          }
          bulkActions={
            can('bookings:approve')
              ? [
                  {
                    label: 'Confirm requests',
                    icon: CircleCheck,
                    eligible: (b) => b.status === 'Pending' && !b.allocated,
                    confirm: (n) =>
                      `${n} pending ${n === 1 ? 'request becomes a confirmed booking' : 'requests become confirmed bookings'}.`,
                    run: (b) =>
                      api.post(`/bookings/${b._id}/transition`, {
                        action: 'confirm',
                      }),
                  },
                ]
              : undefined
          }
          empty={
            view.empty || {
              title: 'No bookings yet',
              description:
                'Take a request by phone, WhatsApp or in person and record it here.',
              action: canWrite && add,
            }
          }
        />
      )}
      {open && (
        <BookingSheet
          booking={open}
          onClose={() => setOpen(null)}
          onSaved={refresh}
        />
      )}
      {action && (
        <ActionForm
          action={action}
          onClose={() => setAction(null)}
          onSaved={refresh}
        />
      )}
      {(creating || isNew) && (
        <BookingForm
          onSaved={refresh}
          onClose={() => {
            setCreating(false);
            if (isNew) setParams({}, { replace: true });
          }}
        />
      )}
    </>
  );
}
