import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Pencil, Plus, Upload } from 'lucide-react';
import { modules } from '../modules/config';
import { recordDetails, titleOf } from '../modules/record';
import { useApi, useCollection } from '../hooks/useApi';
import { api } from '../services/api';
import { useAuth } from '../store/auth';
import { useToasts } from '../store/toasts';
import { acres, datetime, errorMessage, money, number } from '../utils/format';
import {
  Badge,
  Details,
  ErrorState,
  Loading,
  PageHeader,
  Panel,
  Timeline,
} from '../components/common';
import { SimpleTable } from '../components/table/DataTable';
import { col } from '../components/table/columns';
import { Tabs } from '../components/ui/tabs';
import { Button } from '../components/ui/button';
import { ResourceForm } from '../components/ResourceForm';
import { BookingForm } from '../components/BookingForm';
const sum = (rows, key) =>
  (rows || []).reduce((total, r) => total + (r[key] || 0), 0);
const link = (path, key) => ({
  render: (r) => <Link to={`/${path}/${r._id}`}>{r[key]}</Link>,
});
const tables = {
  bookings: [
    col('number', 'Booking', null, {
      render: (r) => (
        <Link to={`/bookings?find=${r.number}&open=${r._id}`}>{r.number}</Link>
      ),
    }),
    col('service.name', 'Service'),
    col('startAt', 'Start', 'datetime'),
    col('agreedRatePaise', 'Agreed rate', null, {
      align: 'right',
      render: (r) => `${money(r.agreedRatePaise)} / ${r.rateUnit}`,
    }),
    col('status', 'Status', 'badge'),
  ],
  fields: [
    col('identifier', 'Field', null, link('fields', 'identifier')),
    col('village.name', 'Village'),
    col('crop', 'Crop'),
    col('areaAcres', 'Area', 'acres'),
  ],
  payments: [
    col('paidAt', 'Received on', 'date'),
    col('invoice.number', 'Invoice'),
    col('method', 'Method', 'badge'),
    col('reference', 'Reference'),
    col('amountPaise', 'Amount received', 'money'),
  ],
  invoices: [
    col('number', 'Invoice'),
    col('issuedAt', 'Issued', 'date'),
    col('totalPaise', 'Invoice amount', 'money'),
    col('paidPaise', 'Received', 'money'),
    col('due', 'Outstanding', 'money', {
      value: (r) =>
        ['Void', 'Draft'].includes(r.status) ? 0 : r.totalPaise - r.paidPaise,
    }),
    col('status', 'Status', 'badge'),
  ],
  jobs: [
    col('booking.number', 'Booking'),
    col('startedAt', 'Started', 'datetime'),
    col('completedAt', 'Completed', 'datetime'),
    col('workingHours', 'Hours', 'hours'),
    col('areaAcres', 'Area', 'acres'),
    col('status', 'Status', 'badge'),
  ],
  maintenance: [
    col('description', 'Work'),
    col('kind', 'Type'),
    col('mechanic.name', 'Mechanic'),
    col('dueAt', 'Due', 'date'),
    col('completedAt', 'Completed', 'date'),
    col('costPaise', 'Cost', 'money'),
    col('status', 'Status', 'badge'),
  ],
  fuel: [
    col('date', 'Date', 'date'),
    col('litres', 'Litres', 'litres'),
    col('engineHours', 'Meter', 'hours'),
    col('costPaise', 'Cost', 'money'),
  ],
  machineExpenses: [
    col('description', 'Description'),
    col('category', 'Category', 'badge'),
    col('date', 'Date', 'date'),
    col('amountPaise', 'Amount', 'money'),
  ],
  rates: [
    col('version', 'Version'),
    col('ratePaise', 'Rate', null, {
      align: 'right',
      render: (r) => `${money(r.ratePaise)} / ${r.unit}`,
    }),
    col('effectiveFrom', 'Effective from', 'datetime'),
    col('changedBy.name', 'Changed by'),
    col('reason', 'Reason'),
  ],
  farmers: [
    col('name', 'Farmer', null, link('farmers', 'name')),
    col('phone', 'Phone'),
    col('groupName', 'Group'),
    col('createdAt', 'Registered', 'date'),
  ],
};
const names = {
  bookings: ['Bookings', 'No bookings yet'],
  fields: ['Fields', 'No fields yet'],
  payments: ['Payments received', 'No payments yet'],
  invoices: ['Invoices', 'No invoices yet'],
  jobs: ['Jobs', 'No jobs yet'],
  maintenance: ['Maintenance', 'No maintenance recorded'],
  fuel: ['Fuel', 'No diesel recorded'],
  machineExpenses: ['Expenses', 'No expenses recorded'],
  rates: ['Rate history', 'No rate changes'],
  farmers: ['Farmers', 'No farmers yet'],
};
function Related({ name, rows, description }) {
  const [title, empty] = names[name];
  return (
    <Panel title={title} description={description} flush>
      <SimpleTable
        columns={tables[name]}
        rows={rows}
        empty={{
          title: empty,
          description: 'Records appear here as work is recorded.',
        }}
      />
    </Panel>
  );
}
function farmerActivity(record, h) {
  return [
    { at: record.createdAt, title: 'Farmer registered' },
    ...h.fields.map((f) => ({
      at: f.createdAt,
      title: 'Field added',
      note: `${f.identifier} · ${acres(f.areaAcres)}`,
    })),
    ...h.bookings.map((b) => ({
      at: b.createdAt,
      title: `Booking ${b.number}`,
      note: `${b.service?.name || 'Service'} for ${datetime(b.startAt)} · ${b.status}`,
    })),
    ...(h.invoices || [])
      .filter((i) => i.issuedAt)
      .map((i) => ({
        at: i.issuedAt,
        title: `Invoice ${i.number}`,
        note: money(i.totalPaise),
      })),
    ...(h.payments || []).map((p) => ({
      at: p.paidAt,
      title: 'Payment received',
      note: `${money(p.amountPaise)} by ${p.method}`,
    })),
  ]
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, 60)
    .map((e) => ({ ...e, time: datetime(e.at) }));
}
function MachineJobs({ id }) {
  const { data, error, reload } = useCollection('/operations/jobs');
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading />;
  const rows = data.items.filter((j) => j.equipment?._id === id);
  return (
    <Related
      name="jobs"
      rows={rows}
      description={`${number(sum(rows, 'workingHours'))} hours and ${acres(sum(rows, 'areaAcres'))} recorded`}
    />
  );
}
function VillageFields({ id }) {
  const { data, error, reload } = useCollection('/fields', { village: id });
  if (error) return <ErrorState message={error} retry={reload} />;
  return data ? (
    <Related
      name="fields"
      rows={data.items}
      description={`${acres(sum(data.items, 'areaAcres'))} in total`}
    />
  ) : (
    <Loading />
  );
}
/** Tabs and headline figures for each kind of record, limited to what the API returned. */
function sections(resource, record, h, can) {
  const tab = (id, label, render) => ({ id, label, render });
  if (resource === 'farmers')
    return {
      figures: [
        ...(h.invoices
          ? [
              ['Outstanding balance', money(h.outstandingPaise)],
              ['Paid in total', money(sum(h.payments, 'amountPaise'))],
            ]
          : []),
        ['Bookings', h.bookings.length],
        ['Land', acres(sum(h.fields, 'areaAcres'))],
      ],
      tabs: [
        tab('fields', 'Fields', () => (
          <Related name="fields" rows={h.fields} />
        )),
        tab('bookings', 'Bookings', () => (
          <Related name="bookings" rows={h.bookings} />
        )),
        ...(h.invoices
          ? [
              tab('payments', 'Payments', () => (
                <div className="stack">
                  <Related name="invoices" rows={h.invoices} />
                  <Related name="payments" rows={h.payments} />
                </div>
              )),
            ]
          : []),
        tab('activity', 'Activity', () => (
          <Panel title="Activity">
            <Timeline items={farmerActivity(record, h)} />
          </Panel>
        )),
      ],
    };
  if (resource === 'villages')
    return {
      figures: [
        ['Registered farmers', number(h.farmerCount)],
        ['Distance from base', `${number(record.distanceKm)} km`],
        [
          'Service coverage',
          record.latitude != null && record.longitude != null
            ? 'On public map'
            : 'Not on map yet',
        ],
      ],
      tabs: [
        tab('farmers', 'Farmers', () => (
          <Related name="farmers" rows={h.farmers} />
        )),
        ...(can('fields:read')
          ? [tab('fields', 'Fields', () => <VillageFields id={record._id} />)]
          : []),
      ],
    };
  if (resource === 'fields')
    return {
      figures: [
        ['Area', acres(record.areaAcres)],
        ['Crop', record.crop || 'Not recorded'],
        ['Jobs', h.jobs.length],
        ['Bookings', h.bookings.length],
      ],
      tabs: [
        tab('jobs', 'Field history', () => (
          <Related name="jobs" rows={h.jobs} />
        )),
        tab('bookings', 'Bookings', () => (
          <Related name="bookings" rows={h.bookings} />
        )),
      ],
    };
  if (resource === 'equipment')
    return {
      figures: [
        ['Status', <Badge key="s">{record.status}</Badge>],
        ['Engine hours', `${number(record.engineHours)} h`],
        ...(h.machineInvoices
          ? [
              ['Billed', money(sum(h.machineInvoices, 'totalPaise'))],
              [
                'Fuel, repairs and expenses',
                money(
                  sum(h.fuel, 'costPaise') +
                    sum(h.maintenance, 'costPaise') +
                    sum(h.machineExpenses, 'amountPaise'),
                ),
              ],
            ]
          : []),
      ],
      tabs: [
        ...(can('jobs:work')
          ? [
              tab('jobs', 'Operational history', () => (
                <MachineJobs id={record._id} />
              )),
            ]
          : []),
        tab('maintenance', 'Maintenance', () => (
          <Related name="maintenance" rows={h.maintenance} />
        )),
        ...(h.fuel
          ? [
              tab('fuel', 'Fuel', () => (
                <Related
                  name="fuel"
                  rows={h.fuel}
                  description={`${number(sum(h.fuel, 'litres'))} L filled`}
                />
              )),
              tab('revenue', 'Revenue', () => (
                <Related name="invoices" rows={h.machineInvoices} />
              )),
              tab('expenses', 'Expenses', () => (
                <Related name="machineExpenses" rows={h.machineExpenses} />
              )),
            ]
          : []),
      ],
    };
  return {
    figures: [
      [
        'Standard rate',
        `${money(record.currentRatePaise)} / ${record.unit.toLowerCase()}`,
      ],
      ['Rate version', record.rateVersion],
      [
        'Status',
        <Badge key="s">{record.active ? 'Active' : 'Inactive'}</Badge>,
      ],
    ],
    tabs: [
      tab('rates', 'Rate history', () => (
        <Related name="rates" rows={h.rates} />
      )),
    ],
  };
}
function EquipmentPhoto({ record, canWrite, reload }) {
  const [busy, setBusy] = useState(false);
  const toast = useToasts((s) => s.add);
  async function upload(e) {
    const input = e.target;
    const file = input.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      input.value = '';
      return toast('Choose an image up to 5 MB.', 'error');
    }
    setBusy(true);
    try {
      const body = new FormData();
      body.append('image', file);
      await api.post(`/equipment/${record._id}/image`, body);
      toast('Equipment photo updated.');
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
      input.value = '';
    }
  }
  return (
    <Panel title="Photo">
      {record.imageUrl ? (
        <img className="record-photo" src={record.imageUrl} alt={record.name} />
      ) : (
        <p className="muted">No photo has been added.</p>
      )}
      {canWrite && (
        <label className="upload">
          <Upload size={16} />
          {busy
            ? 'Uploading…'
            : record.imageUrl
              ? 'Replace photo'
              : 'Add photo'}
          <input
            type="file"
            className="sr-only"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={upload}
          />
          <small>JPEG, PNG or WebP, up to 5 MB</small>
        </label>
      )}
    </Panel>
  );
}
export function DetailPage({ resource }) {
  const { id } = useParams();
  const config = modules[resource];
  const [params, setParams] = useSearchParams();
  const { data: record, error, reload } = useApi(`/${resource}/${id}`);
  const history = useApi(`/${resource}/${id}/history`);
  const [editing, setEditing] = useState(false);
  const [booking, setBooking] = useState(false);
  const can = useAuth((s) => s.can);
  const canWrite = can(`${resource}:write`);
  function refresh() {
    reload();
    history.reload();
  }
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!record) return <Loading />;
  const h = history.data;
  const content = h && sections(resource, record, h, can);
  const tab = params.get('tab') || 'overview';
  const active = content?.tabs.find((t) => t.id === tab);
  const canBook =
    can('bookings:write') &&
    (resource === 'farmers' ||
      (resource === 'rental-services' && record.active));
  return (
    <>
      <PageHeader
        title={titleOf(record)}
        description={
          [
            record.code,
            record.category?.name,
            record.village?.name,
            record.farmer?.name,
            record.district,
          ]
            .filter((v) => typeof v === 'string')
            .join(' · ') || config.singular
        }
      >
        {canWrite && (
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil size={15} />
            Edit
          </Button>
        )}
        {canBook && (
          <Button onClick={() => setBooking(true)}>
            <Plus size={16} />
            Create booking
          </Button>
        )}
      </PageHeader>
      {content && (
        <dl className="figure-strip">
          {content.figures.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="page-tabs">
        <Tabs
          items={[
            { id: 'overview', label: 'Overview' },
            ...(content?.tabs || []),
          ]}
          value={active ? tab : 'overview'}
          onChange={(next) =>
            setParams(next === 'overview' ? {} : { tab: next }, {
              replace: true,
            })
          }
        />
      </div>
      {active ? (
        active.render()
      ) : (
        <div className="detail-grid">
          <Panel title="Details">
            <Details
              items={[
                ...recordDetails(config, record),
                ['Added', datetime(record.createdAt)],
                ['Last updated', datetime(record.updatedAt)],
              ]}
            />
          </Panel>
          <div className="stack">
            {resource === 'equipment' && (
              <EquipmentPhoto
                record={record}
                canWrite={canWrite}
                reload={reload}
              />
            )}
            {resource === 'farmers' && h && (
              <Related name="bookings" rows={h.bookings.slice(0, 5)} />
            )}
            {resource === 'fields' && h && (
              <Related name="jobs" rows={h.jobs.slice(0, 5)} />
            )}
            {resource === 'rental-services' && h && (
              <Related name="rates" rows={h.rates.slice(0, 5)} />
            )}
            {resource === 'villages' && h && (
              <Related name="farmers" rows={h.farmers.slice(0, 8)} />
            )}
            {history.error && (
              <ErrorState message={history.error} retry={history.reload} />
            )}
            {history.loading && !h && <Loading />}
          </div>
        </div>
      )}
      {active && h && (
        <p className="history-note">
          Each list shows up to {h.historyLimit} of the most recent records.
        </p>
      )}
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
          service={resource === 'rental-services' ? record : undefined}
          farmer={resource === 'farmers' ? record : undefined}
          onClose={() => setBooking(false)}
          onSaved={refresh}
        />
      )}
    </>
  );
}
