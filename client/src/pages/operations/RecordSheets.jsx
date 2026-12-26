import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { Sheet } from '../../components/ui/sheet';
import { Button } from '../../components/ui/button';
import { Badge, Details, Loading, Timeline } from '../../components/common';
import { SimpleTable } from '../../components/table/DataTable';
import { col, show } from '../../components/table/columns';
import { StatusSteps } from '../../components/BookingSheet';
import { Photos } from '../../components/Photos';
import { ConfirmationLink } from '../../components/ConfirmationLink';
import { InvoicePrint } from './InvoicePrint';
import { useApi, useCollection } from '../../hooks/useApi';
import { useAuth } from '../../store/auth';
import { outstanding, views } from '../../modules/views';
import {
  acres,
  date,
  datetime,
  money,
  number,
  plural,
} from '../../utils/format';
const paymentColumns = [
  col('paidAt', 'Received', 'datetime'),
  col('method', 'Method', 'badge'),
  col('reference', 'Reference'),
  col('amountPaise', 'Amount', 'money'),
];
function InvoiceSheet({ row: i, footer, onClose }) {
  const farmer = useApi(i.farmer ? `/farmers/${i.farmer._id}` : null);
  const history = useApi(i.farmer ? `/farmers/${i.farmer._id}/history` : null);
  const payments = history.data?.payments.filter(
    (p) => p.invoice?._id === i._id,
  );
  const service = history.data?.bookings.find((b) => b._id === i.booking?._id)
    ?.service?.name;
  return (
    <Sheet
      title={i.number}
      description={`Issued ${date(i.issuedAt)}`}
      badge={<Badge>{i.status}</Badge>}
      onClose={onClose}
      footer={
        <>
          <Button
            variant="outline"
            onClick={() => window.print()}
            title="Print, or save as PDF from the print dialog"
          >
            <Printer size={16} />
            Print or save PDF
          </Button>
          {footer}
        </>
      }
    >
      <dl className="mini-figures">
        <div>
          <dt>Invoice amount</dt>
          <dd>{money(i.totalPaise)}</dd>
        </div>
        <div>
          <dt>Received</dt>
          <dd>{money(i.paidPaise)}</dd>
        </div>
        <div className={outstanding(i) && i.status !== 'Void' ? 'due' : ''}>
          <dt>Outstanding</dt>
          <dd>{money(i.status === 'Void' ? 0 : outstanding(i))}</dd>
        </div>
      </dl>
      <h3 className="sub-title">Billed to</h3>
      <Details
        items={[
          [
            'Farmer',
            i.farmer ? (
              <Link to={`/farmers/${i.farmer._id}`}>{i.farmer.name}</Link>
            ) : (
              'Archived farmer'
            ),
          ],
          ['Village', farmer.data?.village?.name],
          ['Phone', farmer.data?.phone],
          ['Email', farmer.data?.email],
        ]}
      />
      <h3 className="sub-title">How it was calculated</h3>
      <Details
        items={[
          ['Service', service],
          ['Booking', i.booking?.number],
          [
            'Measured quantity',
            i.quantity == null
              ? null
              : `${number(i.quantity, 6)} ${i.unit?.toLowerCase() || ''}`,
          ],
          [
            'Agreed rate',
            i.agreedRatePaise == null ? null : money(i.agreedRatePaise),
          ],
          ['Subtotal', money(i.subtotalPaise)],
          [
            'Discount',
            i.discountPaise ? `− ${money(i.discountPaise)}` : 'None',
          ],
          ['Extra charges', i.chargesPaise ? money(i.chargesPaise) : 'None'],
          i.dueAt && ['Due', date(i.dueAt)],
        ]}
      />
      <h3 className="sub-title">Payments received</h3>
      {history.loading && !history.data ? (
        <Loading rows={2} />
      ) : (
        <SimpleTable
          columns={paymentColumns}
          rows={payments}
          empty={{
            title: 'No payments yet',
            description: 'Collected payments for this invoice appear here.',
          }}
        />
      )}
      <InvoicePrint invoice={i} farmer={farmer.data} service={service} />
    </Sheet>
  );
}
const jobSteps = [
  'Scheduled',
  'In Progress',
  'Awaiting confirmation',
  'Completed',
];
function JobSheet({ row: j, footer, onClose, onChange }) {
  const can = useAuth((s) => s.can);
  const measurements = useCollection(
    can('dispatch:write') ? '/operations/measurements' : null,
  );
  const measured = measurements.data?.items.find((m) => m.job?._id === j._id);
  const after = (status) =>
    jobSteps.indexOf(j.status) >= jobSteps.indexOf(status);
  return (
    <Sheet
      title={j.booking?.number || 'Field job'}
      description={[j.equipment?.name, j.employee?.name]
        .filter(Boolean)
        .join(' · ')}
      badge={<Badge>{j.status}</Badge>}
      onClose={onClose}
      footer={footer}
    >
      <StatusSteps
        steps={jobSteps}
        at={j.status}
        stopped={j.status === 'Cancelled'}
      />
      {j.status === 'Awaiting confirmation' && <ConfirmationLink job={j._id} />}
      <h3 className="sub-title">Work recorded</h3>
      <Details
        items={[
          [
            'Starting reading',
            j.startedAt ? `${number(j.startReading)} h` : null,
          ],
          [
            'Ending reading',
            j.completedAt ? `${number(j.endReading)} h` : null,
          ],
          [
            'Hours worked',
            j.completedAt ? `${number(j.workingHours)} h` : null,
          ],
          ['Area covered', j.completedAt ? acres(j.areaAcres) : null],
          ['Fuel consumed', j.completedAt ? `${number(j.fuelLitres)} L` : null],
          [
            'Machine',
            j.equipment && (
              <Link to={`/equipment/${j.equipment._id}`}>
                {j.equipment.name}
              </Link>
            ),
          ],
          j.notes && ['Notes', j.notes, true],
        ]}
      />
      <h3 className="sub-title">Timeline</h3>
      <Timeline
        items={[
          {
            title: 'Job scheduled',
            time: datetime(j.createdAt),
            note:
              j.booking &&
              `Planned ${datetime(j.booking.startAt)} to ${datetime(j.booking.endAt)}`,
          },
          ...(j.status === 'Cancelled'
            ? [
                {
                  title: 'Job cancelled',
                  time: datetime(j.updatedAt),
                  state: 'stopped',
                },
              ]
            : [
                {
                  title: 'Work started',
                  time: j.startedAt && datetime(j.startedAt),
                  state: j.startedAt ? 'done' : 'waiting',
                },
                {
                  title: 'Work completed and measured',
                  time: j.completedAt && datetime(j.completedAt),
                  state: j.completedAt ? 'done' : 'waiting',
                  note:
                    measured &&
                    `${plural(measured.quantity, measured.unit.toLowerCase())} recorded by ${measured.recordedBy?.name || 'a team member'}`,
                },
                {
                  title: 'Farmer confirmed, invoice issued',
                  time: measured?.confirmedAt && datetime(measured.confirmedAt),
                  state: after('Completed') ? 'done' : 'waiting',
                  note: measured?.confirmedByName,
                },
              ]),
        ]}
      />
      <h3 className="sub-title">Photographs</h3>
      <Photos
        row={j}
        resource="jobs"
        editable={j.status === 'In Progress'}
        onChange={onChange}
      />
    </Sheet>
  );
}
function GenericSheet({ tab, row, footer, onClose, onChange }) {
  const view = views[tab];
  const status = view.columns.find((c) => c.key === 'status');
  return (
    <Sheet
      title={show(view.columns[0], row)}
      description={view.label}
      badge={status && show(status, row)}
      onClose={onClose}
      footer={footer}
    >
      <Details
        items={view.columns
          .slice(1)
          .filter((c) => c !== status)
          .map((c) => [c.label, show(c, row)])}
      />
      {tab === 'deposits' && (
        <>
          <h3 className="sub-title">Condition photographs</h3>
          <Photos
            row={row}
            resource="deposits"
            editable={row.status === 'Held'}
            onChange={onChange}
          />
        </>
      )}
      {tab === 'repairs' && (
        <>
          <h3 className="sub-title">Progress</h3>
          <Timeline
            items={[
              {
                title:
                  row.kind === 'Breakdown'
                    ? 'Breakdown reported'
                    : 'Service planned',
                time: datetime(row.createdAt),
              },
              {
                title: 'Work started',
                time: row.startedAt && datetime(row.startedAt),
                state: row.startedAt || row.completedAt ? 'done' : 'waiting',
              },
              {
                title: 'Work completed',
                time: row.completedAt && datetime(row.completedAt),
                state: row.completedAt ? 'done' : 'waiting',
                note: row.work,
              },
            ]}
          />
        </>
      )}
    </Sheet>
  );
}
export function OperationSheet(props) {
  if (props.tab === 'invoices') return <InvoiceSheet {...props} />;
  if (props.tab === 'jobs') return <JobSheet {...props} />;
  return <GenericSheet {...props} />;
}
