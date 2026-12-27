import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Archive, Pencil, Plus, ShieldCheck, UserPlus } from 'lucide-react';
import { modules } from '../modules/config';
import { recordDetails, titleOf } from '../modules/record';
import { useAuth } from '../store/auth';
import { api } from '../services/api';
import { Button } from '../components/ui/button';
import { Sheet } from '../components/ui/sheet';
import { DataTable } from '../components/table/DataTable';
import { Deactivate } from '../components/Deactivate';
import { ResourceForm } from '../components/ResourceForm';
import { BookingForm } from '../components/BookingForm';
import { ServiceCard } from '../components/ServiceCard';
import { SectionTabs } from '../components/shell/SectionTabs';
import { SheetActions } from '../components/SheetActions';
import { Permissions } from './users/Permissions';
import { AccountActivity } from './users/AccountActivity';
import { Details, PageHeader } from '../components/common';
/** Team members have no page of their own; every action on them is in this panel. */
function MemberSheet({ record, actions, onClose }) {
  const canAudit = useAuth((s) => s.can('audit:read'));
  return (
    <Sheet
      title={titleOf(record)}
      description="Team member"
      onClose={onClose}
      footer={actions.length > 0 && <SheetActions actions={actions} />}
    >
      <Details
        items={recordDetails(modules.users, record).filter(
          // Only the record that belongs to this role.
          ([label]) =>
            label !==
            (record.role === 'Farmer' ? 'Employee record' : 'Farmer record'),
        )}
      />
      {canAudit && <AccountActivity user={record._id} />}
    </Sheet>
  );
}
export function ResourcePage({ resource }) {
  const config = modules[resource];
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const can = useAuth((s) => s.can);
  const me = useAuth((s) => s.user);
  const canWrite = can(`${resource}:write`);
  const members = resource === 'users';
  // Services are shown as photo cards with their own menu.
  const cards = resource === 'rental-services';
  const canArchive = can('records:delete');
  const [editor, setEditor] = useState(null);
  const [archiving, setArchiving] = useState(null);
  const [open, setOpen] = useState(null);
  const [service, setService] = useState(null);
  const [granting, setGranting] = useState(null);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((r) => r + 1);
  // New team members have a page of their own.
  const creating = canWrite && !members && search.get('new') === '1';
  const closeEditor = () => {
    setEditor(null);
    if (creating) setSearch({}, { replace: true });
  };
  const status = search.get('status');
  const then = (next) => () => {
    next(open);
    setOpen(null);
  };
  const actions = open
    ? [
        canWrite && {
          label: 'Edit',
          icon: Pencil,
          primary: true,
          onSelect: then(setEditor),
        },
        !['Owner', 'Farmer'].includes(open.role) &&
          can('users:permissions') && {
            label: 'Permissions',
            icon: ShieldCheck,
            onSelect: then(setGranting),
          },
        canWrite &&
          open._id !== me._id && {
            label: 'Deactivate',
            icon: Archive,
            tone: 'danger',
            onSelect: then(setArchiving),
          },
      ].filter(Boolean)
    : [];
  const cardActions = (row) =>
    [
      row.active &&
        can('bookings:write') && {
          label: 'Create booking',
          icon: Plus,
          onSelect: () => setService(row),
        },
      canWrite && {
        label: 'Edit',
        icon: Pencil,
        onSelect: () => setEditor(row),
      },
      canArchive && {
        label: 'Deactivate',
        icon: Archive,
        tone: 'danger',
        onSelect: () => setArchiving(row),
      },
    ].filter(Boolean);
  const add = members
    ? canWrite && (
        <Button asChild>
          <Link to="/enroll">
            <UserPlus size={16} />
            Enroll staff
          </Link>
        </Button>
      )
    : canWrite && (
        <Button onClick={() => setEditor({})}>
          <Plus size={16} />
          Add {config.singular}
        </Button>
      );
  return (
    <>
      <PageHeader title={config.title}>{add}</PageHeader>
      <SectionTabs />
      <DataTable
        key={status}
        id={resource}
        endpoint={`/${resource}`}
        columns={config.columns}
        filters={config.filters}
        initial={status ? { status } : undefined}
        serverSearch
        card={cards ? ServiceCard : undefined}
        rowActions={cards ? cardActions : undefined}
        bulkActions={
          cards && canArchive
            ? [
                {
                  label: 'Deactivate',
                  icon: Archive,
                  tone: 'danger',
                  confirm: (n) =>
                    `${n} ${n === 1 ? 'service' : 'services'} will leave the active lists. History is kept. Services still in use are skipped.`,
                  run: (row) => api.delete(`/${resource}/${row._id}`),
                },
              ]
            : undefined
        }
        searchLabel={config.search}
        rowName={titleOf}
        onOpen={
          members ? setOpen : (row) => navigate(`/${resource}/${row._id}`)
        }
        revision={revision}
        empty={{
          title: `No ${config.title.toLowerCase()} yet`,
          description: canWrite
            ? `Add your first ${config.singular} to start using this list.`
            : 'Records will appear here once your team adds them.',
        }}
      />
      {open && (
        <MemberSheet
          record={open}
          actions={actions}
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
        <Deactivate
          resource={resource}
          record={archiving}
          onClose={() => setArchiving(null)}
          onDone={refresh}
        />
      )}
    </>
  );
}
