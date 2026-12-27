import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Archive, Pencil, Plus, ShieldCheck } from 'lucide-react';
import { modules } from '../modules/config';
import { recordDetails, titleOf } from '../modules/record';
import { useAuth } from '../store/auth';
import { Button } from '../components/ui/button';
import { Sheet } from '../components/ui/sheet';
import { DataTable } from '../components/table/DataTable';
import { Deactivate } from '../components/Deactivate';
import { ResourceForm } from '../components/ResourceForm';
<<<<<<< Updated upstream
import { BookingForm } from '../components/BookingForm';
import { ServiceCard, ServicePhoto } from '../components/ServiceCard';
=======
import { SectionTabs } from '../components/shell/SectionTabs';
import { SheetActions } from '../components/SheetActions';
>>>>>>> Stashed changes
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
<<<<<<< Updated upstream
      {resource === 'equipment' && record.imageUrl && (
        <img
          className="record-photo"
          src={record.imageUrl}
          alt={record.name}
          loading="lazy"
        />
      )}
      {resource === 'rental-services' && <ServicePhoto service={record} />}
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
      {resource === 'users' && canAudit && (
        <AccountActivity user={record._id} />
      )}
=======
      <Details items={recordDetails(modules.users, record)} />
      {canAudit && <AccountActivity user={record._id} />}
>>>>>>> Stashed changes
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
  const [editor, setEditor] = useState(null);
  const [archiving, setArchiving] = useState(null);
  const [open, setOpen] = useState(null);
  const [granting, setGranting] = useState(null);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((r) => r + 1);
  const creating = canWrite && search.get('new') === '1';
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
        open.role !== 'Owner' &&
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
  const add = canWrite && (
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
        card={resource === 'rental-services' ? ServiceCard : undefined}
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
