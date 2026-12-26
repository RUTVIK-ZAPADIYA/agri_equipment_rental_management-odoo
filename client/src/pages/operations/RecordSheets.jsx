import { Link } from 'react-router-dom';
import { Copy, Download, ExternalLink, Phone } from 'lucide-react';
import { Sheet } from '../../components/ui/sheet';
import { Button } from '../../components/ui/button';
import { Badge, Details, Loading, Timeline } from '../../components/common';
import { SimpleTable } from '../../components/table/DataTable';
import { col, show } from '../../components/table/columns';
import { SheetActions } from '../../components/SheetActions';
import { Photos } from '../../components/Photos';
import { useApi } from '../../hooks/useApi';
import { api } from '../../services/api';
import { download } from '../../services/download';
import { useToasts } from '../../store/toasts';
import { display, heading } from '../../utils/columns';
import { outstanding, views } from '../../modules/views';
import {
  date,
  datetime,
  errorMessage,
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
function InvoiceSheet({ row: i, actions, onClose }) {
  const toast = useToasts((s) => s.add);
  const attempt = (work) => async () => {
    try {
      await work();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };
  const page = async () => {
    const { data } = await api.get(`/operations/invoices/${i._id}/link`);
    return window.location.origin + data.data.path;
  };
  const issued = i.status !== 'Draft';
  const all = [
    ...actions,
    ...(issued
      ? [
          {
            label: 'Copy payment link',
            icon: Copy,
            onSelect: attempt(async () => {
              const link = await page();
              try {
                await navigator.clipboard.writeText(link);
                toast('Payment link copied. Send it to the farmer.');
              } catch {
                window.prompt('Copy this link:', link);
              }
            }),
          },
          {
            label: 'Open payment page',
            icon: ExternalLink,
            onSelect: attempt(async () => {
              // Opened first: browsers block windows that appear after a wait.
              const view = window.open('', '_blank');
              try {
                const link = await page();
                if (view) view.location = link;
                else window.location.assign(link);
              } catch (err) {
                view?.close();
                throw err;
              }
            }),
          },
        ]
      : []),
  ];
  if (issued)
    all.splice(all[0]?.primary ? 1 : 0, 0, {
      label: 'Download PDF',
      icon: Download,
      onSelect: attempt(() =>
        download(`/operations/invoices/${i._id}/pdf`, i.number + '.pdf'),
      ),
    });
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
      footer={all.length > 0 && <SheetActions actions={all} />}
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
            'Work measured',
            i.quantity == null
              ? null
              : plural(i.quantity, i.unit?.toLowerCase() || 'hour'),
          ],
          [
            'Agreed rate',
            i.agreedRatePaise == null
              ? null
              : `${money(i.agreedRatePaise)} / ${(i.unit || 'Hour').toLowerCase()}`,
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
function GenericSheet({ tab, row, actions, onClose, onChange }) {
  const view = views[tab];
  const status = view.columns.find((c) => c.key === 'status');
  return (
    <Sheet
      title={show(view.columns[0], row)}
      description={view.label}
      badge={status && show(status, row)}
      onClose={onClose}
      footer={actions.length > 0 && <SheetActions actions={actions} />}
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
  return <GenericSheet {...props} />;
}
