import { Link } from 'react-router-dom';
import { Phone, Printer } from 'lucide-react';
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
import { display, heading } from '../../utils/columns';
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
  const payments = history.data?.payments?.filter(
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
          [
            'Extra charges',
            i.chargesPaise
              ? [money(i.chargesPaise), i.chargesNote]
                  .filter(Boolean)
                  .join(' · ')
              : 'None',
          ],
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
const verifiedSteps = [
  ...jobSteps.slice(0, 3),
  'Awaiting verification',
  'Completed',
];
function JobSheet({ row: j, footer, onClose, onChange }) {
  const can = useAuth((s) => s.can);
  const measurements = useCollection(
    can('dispatch:write') ? '/operations/measurements' : null,
  );
  const measured = measurements.data?.items.find((m) => m.job?._id === j._id);
  const steps = j.requiresVerification ? verifiedSteps : jobSteps;
  // A returned job waits at the same point as one the farmer has not confirmed.
  const at = j.status === 'Returned' ? 'Awaiting confirmation' : j.status;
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
      <StatusSteps steps={steps} at={at} stopped={j.status === 'Cancelled'} />
      {j.status === 'Awaiting confirmation' && <ConfirmationLink job={j._id} />}
      {j.recordedOffline && (
        <p className="sheet-note">
          Recorded without a connection and received later. Times come from the
          operator’s device, so check them before approving.
        </p>
      )}
      {(j.instructions || j.reviewNote) && (
        <Details
          items={[
            j.instructions && ['Instructions', j.instructions, true],
            j.reviewNote && ['Review note', j.reviewNote, true],
          ]}
        />
      )}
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
      {j.progress?.length > 0 && (
        <>
          <h3 className="sub-title">Progress entries</h3>
          <Timeline
            items={j.progress.map((p) => ({
              id: p._id,
              title:
                [
                  p.areaAcres != null && acres(p.areaAcres),
                  p.engineHours != null && `${number(p.engineHours)} h`,
                  p.fuelLitres != null && `${number(p.fuelLitres)} L`,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Note',
              time: [datetime(p.at), p.recordedBy?.name]
                .filter(Boolean)
                .join(' · '),
              note: p.notes,
            }))}
          />
        </>
      )}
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
                  title: 'Farmer confirmed',
                  time: measured?.confirmedAt && datetime(measured.confirmedAt),
                  state: ['Awaiting verification', 'Completed'].includes(
                    j.status,
                  )
                    ? 'done'
                    : 'waiting',
                  note: measured?.confirmedByName,
                },
                {
                  title: j.requiresVerification
                    ? 'Verified, invoice issued'
                    : 'Invoice issued',
                  time: j.verifiedAt && datetime(j.verifiedAt),
                  state: j.status === 'Completed' ? 'done' : 'waiting',
                  note: j.verifiedBy?.name,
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

function Changes({ row }) {
  const keys = [
    ...new Set([
      ...Object.keys(row.before || {}),
      ...Object.keys(row.after || {}),
    ]),
  ];
  if (!keys.length) return null;
  const text = (value, key) =>
    Array.isArray(value)
      ? value
          .map((v) => (typeof v === 'object' ? JSON.stringify(v) : v))
          .join(', ') || '—'
      : value && typeof value === 'object'
        ? JSON.stringify(value)
        : display(value, key);
  return (
    <>
      <h3 className="sub-title">What changed</h3>
      <SimpleTable
        columns={[
          col('key', 'Field', null, { render: (r) => heading(r.key) }),
          col('before', 'Before', null, {
            render: (r) => text(r.before, r.key),
          }),
          col('after', 'After', null, { render: (r) => text(r.after, r.key) }),
        ]}
        rows={keys.map((key) => ({
          _id: key,
          key,
          before: row.before?.[key],
          after: row.after?.[key],
        }))}
      />
    </>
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
      {tab === 'auditLog' && <Changes row={row} />}
      {tab === 'tasks' && (
        <>
          {row.farmer?.phone && (
            <Button variant="outline" className="mt-4" asChild>
              <a href={`tel:${row.farmer.phone}`}>
                <Phone size={16} />
                Call {row.farmer.name}
              </a>
            </Button>
          )}
          {row.details && <p className="sheet-note">{row.details}</p>}
          <h3 className="sub-title">Contact history</h3>
          <Timeline
            items={[
              {
                title: 'Created',
                time: datetime(row.createdAt),
                note: [row.createdBy?.name, row.channel]
                  .filter(Boolean)
                  .join(' · '),
              },
              ...row.notes.map((n) => ({
                id: n._id,
                title: n.note,
                time: datetime(n.at),
                note: [n.by?.name, n.channel].filter(Boolean).join(' · '),
              })),
              ...(row.completedAt
                ? [
                    {
                      title: 'Completed',
                      time: datetime(row.completedAt),
                      note: row.outcome,
                    },
                  ]
                : []),
            ]}
          />
        </>
      )}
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
              ...(row.activity || []).map((a) => ({
                id: a._id,
                title: `${a.kind}: ${a.note}`,
                time: datetime(a.at),
                note: [
                  a.by?.name,
                  a.engineHours != null && `${number(a.engineHours)} h`,
                ]
                  .filter(Boolean)
                  .join(' · '),
              })),
              ...(row.submittedAt && row.requiresApproval
                ? [
                    {
                      title: 'Submitted for approval',
                      time: datetime(row.submittedAt),
                      note: row.reviewNote && `Review: ${row.reviewNote}`,
                    },
                  ]
                : []),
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
