import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ExternalLink,
  Eye,
  Pencil,
  Plus,
  ShieldCheck,
  Tractor,
} from 'lucide-react';
import { modules } from '../modules/config';
import { recordDetails, titleOf } from '../modules/record';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { useToasts } from '../store/toasts';
import { api } from '../services/api';
import { errorMessage, money, number } from '../utils/format';
import { Button } from '../components/ui/button';
import { Sheet } from '../components/ui/sheet';
import { DataTable } from '../components/table/DataTable';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ResourceForm } from '../components/ResourceForm';
import { BookingForm } from '../components/BookingForm';
import { Permissions } from './users/Permissions';
import { AccountActivity } from './users/AccountActivity';
import { Badge, Details, Loading, PageHeader } from '../components/common';
const figures = {
  farmers: (h) => [
    ...(h.invoices ? [['Outstanding balance', money(h.outstandingPaise)]] : []),
    ['Fields', h.fields.length],
    ['Bookings', h.bookings.length],
  ],
  villages: (h) => [['Registered farmers', number(h.farmerCount)]],
  fields: (h) => [
    ['Bookings', h.bookings.length],
    ['Jobs', h.jobs.length],
  ],
  equipment: (h) => [
    ['Services recorded', h.maintenance.length],
    ...(h.machineInvoices
      ? [['Rental invoices', h.machineInvoices.length]]
      : []),
  ],
  'rental-services': (h) => [['Rate changes', h.rates.length]],
};
function RecordSheet({
  resource,
  record,
  canWrite,
  onEdit,
  onBook,
  onPermissions,
  onClose,
}) {
  const canAudit = useAuth((s) => s.can('audit:read'));
  const config = modules[resource];
  const history = useApi(
    resource === 'users' ? null : `/${resource}/${record._id}/history`,
  );
  return (
    <Sheet
      title={titleOf(record)}
      description={config.singular[0].toUpperCase() + config.singular.slice(1)}
      onClose={onClose}
      footer={
        <>
          {canWrite && (
            <Button variant="outline" onClick={onEdit}>
              <Pencil size={15} />
              Edit
            </Button>
          )}
          {onPermissions && (
            <Button onClick={onPermissions}>
              <ShieldCheck size={15} />
              Permissions
            </Button>
          )}
          {onBook && (
            <Button variant="outline" onClick={onBook}>
              <Plus size={15} />
              Create booking
            </Button>
          )}
          {resource !== 'users' && (
            <Button asChild>
              <Link to={`/${resource}/${record._id}`}>
                <ExternalLink size={15} />
                Open full record
              </Link>
            </Button>
          )}
        </>
      }
    >
      {resource === 'equipment' && record.imageUrl && (
        <img
          className="record-photo"
          src={record.imageUrl}
          alt={record.name}
          loading="lazy"
        />
      )}
      {history.loading && !history.data ? (
        <Loading rows={1} />
      ) : (
        history.data && (
          <dl className="mini-figures">
            {figures[resource](history.data).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )
      )}
      <Details items={recordDetails(config, record)} />
      {resource === 'users' && (
        <p className="sheet-note">
          <Link className="text-link" to="/roles">
            See what the {record.role} role can do
          </Link>
        </p>
      )}
      {resource === 'users' && canAudit && (
        <AccountActivity user={record._id} />
      )}
    </Sheet>
  );
}
function EquipmentCard({ record, onOpen }) {
  return (
    <button
      type="button"
      className="machine-card"
      onClick={() => onOpen(record)}
    >
      {record.imageUrl ? (
        <img src={record.imageUrl} alt="" loading="lazy" />
      ) : (
        <span className="machine-blank">
          <Tractor size={34} strokeWidth={1.4} />
        </span>
      )}
      <span className="machine-body">
        <strong>{record.name}</strong>
        <small>
          {record.code} · {record.category?.name}
        </small>
        <span>
          <Badge>{record.status}</Badge>
          <small>{number(record.engineHours)} h</small>
        </span>
        <small>{record.currentLocation || 'Location not recorded'}</small>
      </span>
    </button>
  );
}
export function ResourcePage({ resource }) {
  const config = modules[resource];
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const can = useAuth((s) => s.can);
  const me = useAuth((s) => s.user);
  const canWrite = can(`${resource}:write`);
  const [editor, setEditor] = useState(null);
  const [archiving, setArchiving] = useState(null);
  const [open, setOpen] = useState(null);
  const [service, setService] = useState(null);
  const [granting, setGranting] = useState(null);
  const canArchive = can(
    resource === 'users' ? 'users:write' : 'records:delete',
  );
  const grantable = (row) =>
    resource === 'users' && row.role !== 'Owner' && can('users:permissions');
  const [revision, setRevision] = useState(0);
  const toast = useToasts((s) => s.add);
  const refresh = () => setRevision((r) => r + 1);
  const creating = canWrite && search.get('new') === '1';
  const closeEditor = () => {
    setEditor(null);
    if (creating) setSearch({}, { replace: true });
  };
  const status = search.get('status');
  const bookable = (row) =>
    resource === 'rental-services' && row.active && can('bookings:write');
  const actions = (row) => [
    ...(resource === 'users'
      ? []
      : [
          {
            label: 'Open full record',
            icon: Eye,
            onSelect: () => navigate(`/${resource}/${row._id}`),
          },
        ]),
    ...(bookable(row)
      ? [
          {
            label: 'Create booking',
            icon: Plus,
            onSelect: () => setService(row),
          },
        ]
      : []),
    ...(canWrite
      ? [{ label: 'Edit', icon: Pencil, onSelect: () => setEditor(row) }]
      : []),
    ...(grantable(row)
      ? [
          {
            label: 'Permissions',
            icon: ShieldCheck,
            onSelect: () => setGranting(row),
          },
        ]
      : []),
    ...(canArchive && row._id !== me._id
      ? [
          {
            label: 'Deactivate',
            icon: Archive,
            tone: 'danger',
            onSelect: () => setArchiving(row),
          },
        ]
      : []),
  ];
  const add = (
    <Button onClick={() => setEditor({})}>
      <Plus size={16} />
      Add {config.singular}
    </Button>
  );
  return (
    <>
      <PageHeader title={config.title} description={config.description}>
        {canWrite && add}
      </PageHeader>
      <DataTable
        key={status}
        id={resource}
        endpoint={`/${resource}`}
        columns={config.columns}
        filters={config.filters}
        initial={status ? { status } : undefined}
        serverSearch
        searchLabel={config.search}
        rowName={titleOf}
        onOpen={setOpen}
        rowActions={canWrite || resource !== 'users' ? actions : undefined}
        revision={revision}
        renderCard={
          resource === 'equipment'
            ? (row) => (
                <EquipmentCard key={row._id} record={row} onOpen={setOpen} />
              )
            : undefined
        }
        bulkActions={
          canArchive
            ? [
                {
                  label: 'Deactivate',
                  icon: Archive,
                  tone: 'danger',
                  eligible: (row) => row._id !== me._id,
                  confirm: (n) =>
                    `${n} ${n === 1 ? 'record' : 'records'} will leave the active lists. History is kept. Records still in use are skipped.`,
                  run: (row) => api.delete(`/${resource}/${row._id}`),
                },
              ]
            : undefined
        }
        empty={{
          title: `No ${config.title.toLowerCase()} yet`,
          description: canWrite
            ? `Add your first ${config.singular} to start using this list.`
            : 'Records will appear here once your team adds them.',
          action: canWrite && add,
        }}
      />
      {open && (
        <RecordSheet
          resource={resource}
          record={open}
          canWrite={canWrite}
          onEdit={() => {
            setEditor(open);
            setOpen(null);
          }}
          onBook={
            bookable(open)
              ? () => {
                  setService(open);
                  setOpen(null);
                }
              : null
          }
          onPermissions={
            grantable(open)
              ? () => {
                  setGranting(open);
                  setOpen(null);
                }
              : null
          }
          onClose={() => setOpen(null)}
        />
      )}
      {granting && (
        <Permissions
          user={granting}
          onClose={() => setGranting(null)}
          onSaved={refresh}
        />
      )}
      {(editor || creating) && (
        <ResourceForm
          resource={resource}
          config={config}
          record={editor?._id ? editor : null}
          onClose={closeEditor}
          onSaved={refresh}
        />
      )}
      {service && (
        <BookingForm service={service} onClose={() => setService(null)} />
      )}
      {archiving && (
        <ConfirmDialog
          title={`Deactivate ${config.singular}?`}
          description={`${titleOf(archiving)} will leave the active lists. Its history is kept. Records still in use cannot be deactivated.`}
          confirm="Deactivate"
          destructive
          onClose={() => setArchiving(null)}
          onConfirm={async () => {
            try {
              await api.delete(`/${resource}/${archiving._id}`);
              toast(`${titleOf(archiving)} deactivated.`);
              refresh();
            } catch (err) {
              toast(errorMessage(err), 'error');
              throw err;
            }
          }}
        />
      )}
    </>
  );
}
