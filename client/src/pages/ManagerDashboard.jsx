import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { Panel } from '../components/common';
import { QuickCreate } from '../components/shell/QuickCreate';
import { SimpleTable } from '../components/table/DataTable';
import { col } from '../components/table/columns';
import { Tabs } from '../components/ui/tabs';
import { useAttention } from '../hooks/useAttention';
import { useBookingSheet } from '../hooks/useBookingSheet';
import { Figures, PortalPage } from './portalParts';
import { Attention, more } from './dashboard/widgets';
const figures = [
  ['delayedJobs', 'Running late', '/dispatch', true],
  ['activeOperators', 'Operators at work', '/bookings?status=In+Progress'],
  ['availableEquipment', 'Free machines', '/equipment?status=Available'],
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
// Requests, unallocated bookings and work to check are listed under “Needs attention”.
const lists = [
  ['delayedJobs', 'Running late', '/dispatch'],
  ['todaysBookings', 'Today’s bookings', '/bookings', bookingColumns],
  ['activeJobs', 'In the field', '/bookings?status=In+Progress'],
  ['upcomingJobs', 'Planned', '/dispatch'],
].map(([id, label, to, columns]) => ({ id, label, to, columns }));
function Work({ data, onOpen }) {
  const [chosen, setChosen] = useState('todaysBookings');
  const shown = lists.filter(
    (l) => data[l.id] && (l.id !== 'delayedJobs' || data[l.id].length),
  );
  const list = shown.find((l) => l.id === chosen) || shown[0];
  if (!list) return null;
  return (
    <Panel title="Work" flush actions={more(list.to)}>
      <div className="panel-tabs">
        <Tabs
          label="Work"
          value={list.id}
          onChange={setChosen}
          items={shown.map(({ id, label }) => ({ id, label }))}
        />
      </div>
      <SimpleTable
        rows={data[list.id]}
        columns={list.columns || jobColumns}
        onOpen={(r) => onOpen(list.columns ? r : r.booking)}
        empty={{
          icon: CalendarDays,
          title: 'Nothing here',
          description: 'Choose another list, or open the dispatch board.',
        }}
      />
    </Panel>
  );
}
export function ManagerDashboard() {
  const attention = useAttention();
  // The dashboard refreshes itself; only the counts need asking again.
  const [open, sheet] = useBookingSheet(attention.reload);
  return (
    <PortalPage
      path="/portal/manager"
      title="Operations today"
      actions={() => <QuickCreate />}
    >
      {({ data }) => (
        <>
          <Figures items={figures} counts={data.counts} />
          <div className="widgets">
            <div className="widget small">
              <Attention />
            </div>
            <div className="widget large">
              <Work data={data.lists} onOpen={open} />
            </div>
          </div>
          {sheet}
        </>
      )}
    </PortalPage>
  );
}
