import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Plus, Upload } from 'lucide-react';
import { modules } from '../modules/config';
import { useApi } from '../hooks/useApi';
import { api } from '../services/api';
import { useAuth } from '../store/auth';
import { useToasts } from '../store/toasts';
import { money, date, datetime, errorMessage } from '../utils/format';
import { Loading, ErrorState, EmptyState, Badge } from '../components/common';
import { Button } from '../components/ui/button';
import { ResourceForm } from '../components/ResourceForm';
import { BookingForm } from '../components/BookingForm';
function HistoryTable({ title, items, columns }) {
  return (
    <section className="panel history-panel">
      <div className="section-heading">
        <h2>{title}</h2>
        <span className="count-pill">{items?.length || 0}</span>
      </div>
      {items?.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {columns.map(([label]) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item._id}>
                  {columns.map(([label, render]) => (
                    <td key={label}>{render(item) ?? '—'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          title={`No ${title.toLowerCase()} yet`}
          description="Records appear here as work is recorded."
        />
      )}
    </section>
  );
}
export function DetailPage({ resource }) {
  const { id } = useParams();
  const config = modules[resource];
  const { data: record, loading, error, reload } = useApi(`/${resource}/${id}`);
  const history = useApi(`/${resource}/${id}/history`);
  const [editing, setEditing] = useState(false);
  const [booking, setBooking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const canWrite = useAuth((s) => s.can(`${resource}:write`));
  const canBook = useAuth((s) => s.can('farmers:write'));
  const toast = useToasts((s) => s.add);
  function refresh() {
    reload();
    history.reload();
  }
  async function upload(e) {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    try {
      const body = new FormData();
      body.append('image', file);
      await api.post(`/equipment/${id}/image`, body);
      toast('Equipment image uploaded.');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }
  if (loading && !record) return <Loading />;
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!record) return null;
  const h = history.data;
  return (
    <>
      <Link to={`/${resource}`} className="back-link">
        <ArrowLeft size={16} />
        Back to {config.title.toLowerCase()}
      </Link>
      <div className="page-heading">
        <div>
          <div className="eyebrow">{config.title.toUpperCase()} / PROFILE</div>
          <h1>{record.name || record.identifier || record.code}</h1>
          <p>Profile, related records, and activity history.</p>
        </div>
        <div className="heading-actions">
          {resource === 'rental-services' && record.active && canBook && (
            <Button onClick={() => setBooking(true)}>
              <Plus size={16} />
              Create booking
            </Button>
          )}
          {canWrite && (
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil size={16} />
              Edit details
            </Button>
          )}
        </div>
      </div>
      <div className="detail-grid">
        <section className="panel profile-panel">
          <div className="section-heading">
            <h2>
              {config.singular[0].toUpperCase() + config.singular.slice(1)}{' '}
              details
            </h2>
          </div>
          {resource === 'equipment' && record.imageUrl && (
            <img
              className="equipment-image"
              src={record.imageUrl}
              alt={record.name}
            />
          )}
          <dl>
            {config.fields
              .filter(
                (field) =>
                  !['password', 'rateReason', 'areaBigha'].includes(field.key),
              )
              .map((field) => {
                const value = record[field.key];
                let display = value ?? '—';
                if (field.reference)
                  display = Array.isArray(value)
                    ? value.map((v) => v.name).join(', ') || '—'
                    : value?.name || value?.identifier || '—';
                if (field.type === 'money')
                  display = value === undefined ? '—' : money(value);
                if (field.type === 'date') display = date(value);
                if (field.type === 'checkbox') display = value ? 'Yes' : 'No';
                return (
                  <div key={field.key}>
                    <dt>{field.label.replace(' (₹)', '')}</dt>
                    <dd>{display === '' ? '—' : display}</dd>
                  </div>
                );
              })}
          </dl>
          {resource === 'equipment' && canWrite && (
            <label className="upload-button">
              <Upload size={16} />
              {uploading ? 'Uploading…' : 'Upload equipment image'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploading}
                onChange={upload}
              />
              <small>JPEG, PNG, WebP · up to 5 MB</small>
            </label>
          )}
        </section>
        <div className="history-stack">
          {history.loading && !h ? (
            <Loading />
          ) : history.error ? (
            <ErrorState message={history.error} retry={history.reload} />
          ) : (
            h && (
              <>
                {resource === 'farmers' && (
                  <>
                    <div className="balance-card">
                      <span>Outstanding balance</span>
                      <strong>{money(h.outstandingPaise)}</strong>
                      <small>
                        Across all issued and partially paid invoices
                      </small>
                    </div>
                    <HistoryTable
                      title="Fields"
                      items={h.fields}
                      columns={[
                        [
                          'Field',
                          (i) => (
                            <Link to={`/fields/${i._id}`}>{i.identifier}</Link>
                          ),
                        ],
                        ['Village', (i) => i.village?.name],
                        ['Area', (i) => `${i.areaAcres} acres`],
                      ]}
                    />
                    <HistoryTable
                      title="Payments"
                      items={h.payments}
                      columns={[
                        ['Date', (i) => date(i.paidAt)],
                        ['Invoice', (i) => i.invoice?.number],
                        ['Amount', (i) => money(i.amountPaise)],
                        ['Method', (i) => i.method],
                      ]}
                    />
                    <HistoryTable
                      title="Invoices"
                      items={h.invoices}
                      columns={[
                        ['Invoice', (i) => i.number],
                        ['Total', (i) => money(i.totalPaise)],
                        ['Paid', (i) => money(i.paidPaise)],
                        ['Status', (i) => <Badge>{i.status}</Badge>],
                      ]}
                    />
                  </>
                )}
                {h.bookings && (
                  <HistoryTable
                    title="Bookings"
                    items={h.bookings}
                    columns={[
                      ['Reference', (i) => i.number],
                      ['Service', (i) => i.service?.name],
                      ['Start', (i) => datetime(i.startAt)],
                      [
                        'Agreed rate',
                        (i) => `${money(i.agreedRatePaise)} / ${i.rateUnit}`,
                      ],
                      ['Status', (i) => <Badge>{i.status}</Badge>],
                    ]}
                  />
                )}
                {h.jobs && (
                  <HistoryTable
                    title="Jobs"
                    items={h.jobs}
                    columns={[
                      ['Booking', (i) => i.booking?.number],
                      ['Started', (i) => datetime(i.startedAt)],
                      ['Completed', (i) => datetime(i.completedAt)],
                      ['Status', (i) => <Badge>{i.status}</Badge>],
                    ]}
                  />
                )}
                {h.maintenance && (
                  <HistoryTable
                    title="Maintenance"
                    items={h.maintenance}
                    columns={[
                      ['Description', (i) => i.description],
                      ['Mechanic', (i) => i.mechanic?.name],
                      ['Due', (i) => date(i.dueAt)],
                      [
                        'Cost',
                        (i) =>
                          i.costPaise === undefined ? '—' : money(i.costPaise),
                      ],
                      ['Status', (i) => <Badge>{i.status}</Badge>],
                    ]}
                  />
                )}
                {h.rates && (
                  <HistoryTable
                    title="Rate history"
                    items={h.rates}
                    columns={[
                      ['Version', (i) => i.version],
                      ['Rate', (i) => `${money(i.ratePaise)} / ${i.unit}`],
                      ['Effective', (i) => datetime(i.effectiveFrom)],
                      ['Changed by', (i) => i.changedBy?.name],
                      ['Reason', (i) => i.reason],
                    ]}
                  />
                )}
                {h.farmers && (
                  <HistoryTable
                    title={`Associated farmers (${h.farmerCount})`}
                    items={h.farmers}
                    columns={[
                      [
                        'Name',
                        (i) => <Link to={`/farmers/${i._id}`}>{i.name}</Link>,
                      ],
                      ['Phone', (i) => i.phone],
                      ['Registered', (i) => date(i.createdAt)],
                    ]}
                  />
                )}
                <p className="history-note">
                  History shows up to {h.historyLimit} of the most recent
                  records per section.
                </p>
              </>
            )
          )}
        </div>
      </div>
      {editing && (
        <ResourceForm
          resource={resource}
          config={config}
          record={record}
          onClose={() => setEditing(false)}
          onSaved={refresh}
        />
      )}
      {booking && (
        <BookingForm
          service={record}
          onClose={() => setBooking(false)}
          onSaved={refresh}
        />
      )}
    </>
  );
}
