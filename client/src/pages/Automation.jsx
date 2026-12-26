import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CircleCheck,
  CloudRain,
  Inbox,
  MailWarning,
  Settings2,
  TimerReset,
  TriangleAlert,
  UserX,
} from 'lucide-react';
import { ActionForm } from '../components/ActionForm';
import { BookingSheet } from '../components/BookingSheet';
import {
  Badge,
  Details,
  ErrorState,
  Loading,
  PageHeader,
  Panel,
} from '../components/common';
import { DataTable, SimpleTable } from '../components/table/DataTable';
import { col, read } from '../components/table/columns';
import { Button } from '../components/ui/button';
import { Sheet } from '../components/ui/sheet';
import { Tabs } from '../components/ui/tabs';
import { useApi } from '../hooks/useApi';
import { useLive } from '../hooks/useLive';
import { absenceForm, automationTabs, rainForm } from '../modules/automation';
import { api } from '../services/api';
import { useAuth } from '../store/auth';
import { useToasts } from '../store/toasts';
import { ago, datetime, errorMessage } from '../utils/format';
import { Figures } from './portalParts';
const figures = [
  ['waiting', 'Waiting in the queue', '/automation?tab=queue', Inbox],
  [
    'attention',
    'Need a decision',
    '/automation?tab=queue',
    TriangleAlert,
    true,
  ],
  [
    'proposals',
    'Changes to approve',
    '/automation?tab=proposals',
    TimerReset,
    true,
  ],
  [
    'failedEvents',
    'Failed steps',
    '/automation?tab=events&status=Failed',
    TriangleAlert,
    true,
  ],
  [
    'failedDeliveries',
    'Undelivered emails',
    '/automation?tab=deliveries&status=Failed',
    MailWarning,
    true,
  ],
].map(([key, label, to, icon, alert]) => ({ key, label, to, icon, alert }));
const queueColumns = [
  col('number', 'Booking'),
  col('farmer.name', 'Farmer'),
  col('service.name', 'Service'),
  col('startAt', 'Wanted for', 'datetime'),
  col('queue.reason', 'Why it waits', null, {
    render: (b) => b.queue?.reason || 'Will be checked shortly',
  }),
  col('requestedAt', 'Received', null, { render: (b) => ago(b.requestedAt) }),
];
const waitingColumns = [
  col('number', 'Booking', null, {
    render: (b) => `${b.position}. ${b.number}`,
  }),
  ...queueColumns.slice(1),
  col('queue.suggestedStart', 'Next free time', 'datetime'),
];
/** Queue rows are short; the sheet and its actions need the whole booking. */
export function useBookingSheet(onSaved) {
  const [booking, setBooking] = useState(null);
  const toast = useToasts((s) => s.add);
  const open = async ({ number }) => {
    try {
      const { data } = await api.get('/bookings', {
        params: { search: number, limit: 1 },
      });
      if (data.data.items[0]) setBooking(data.data.items[0]);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };
  const sheet = booking && (
    <BookingSheet
      booking={booking}
      onClose={() => setBooking(null)}
      onSaved={onSaved}
    />
  );
  return [open, sheet];
}
function Queue({ revision, onChange }) {
  const { data, error, reload } = useApi('/automation/queue', undefined, {
    revision,
  });
  const [open, sheet] = useBookingSheet(onChange);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading rows={6} />;
  return (
    <>
      {data.attention.length > 0 && (
        <Panel
          title={`Needs a decision (${data.attention.length})`}
          description="Automation stopped here because only a person can decide or complete this."
          flush
        >
          <SimpleTable
            rows={data.attention}
            columns={queueColumns}
            onOpen={open}
          />
        </Panel>
      )}
      <Panel
        title={`Waiting in order of arrival (${data.total})`}
        description="The server records when a request arrives. Nobody can move ahead without a manager’s recorded reason."
        flush
      >
        <SimpleTable
          rows={data.waiting}
          columns={waitingColumns}
          onOpen={open}
          empty={{
            icon: CircleCheck,
            title: 'Nobody is waiting',
            description:
              'Requests stay here only while no machine or operator is free.',
          }}
        />
      </Panel>
      {sheet}
    </>
  );
}
function Options({ title, options }) {
  return (
    <>
      <h3 className="sub-title">{title}</h3>
      <ul className="auto-list">
        {options.map((o) => (
          <li key={o.id}>
            <span>
              <strong>{o.name}</strong>
              <small>
                {o.ok ? `${o.travelMinutes} min kept for travel` : o.reason}
              </small>
            </span>
            <Badge>{o.ok ? 'Available' : 'Not possible'}</Badge>
          </li>
        ))}
      </ul>
    </>
  );
}
const plain = (value) =>
  Array.isArray(value)
    ? value.join(', ')
    : /^\d{4}-\d\d-\d\dT/.test(value)
      ? datetime(value)
      : typeof value === 'object'
        ? ''
        : String(value);
const words = {
  state: 'Queue',
  code: 'Code',
  status: 'Status',
  startAt: 'Start',
  endAt: 'End',
  machines: 'Machine',
  operator: 'Operator',
  duty: 'Duty',
  proposal: 'Proposal',
};
const changes = (value) =>
  Object.entries(value || {})
    .map(([key, v]) => [words[key] || key, v == null ? '' : plain(v)])
    .filter(([, v]) => v);
function Decision({ run: r, onClose }) {
  return (
    <Sheet
      title={r.decision}
      description={[r.entity?.label, datetime(r.createdAt)]
        .filter(Boolean)
        .join(' · ')}
      badge={<Badge>{r.status}</Badge>}
      onClose={onClose}
    >
      <Details
        items={[
          ['Reason', r.reason, true],
          ['Workflow', r.workflow],
          ['Trigger', r.trigger],
          ['Decided by', r.actor?.name || 'System'],
          ['Attempt', r.attempt],
          ['Reference', r.number],
        ].filter(([, v]) => v)}
      />
      {changes(r.before).length > 0 && (
        <>
          <h3 className="sub-title">Before</h3>
          <Details items={changes(r.before)} />
        </>
      )}
      {changes(r.after).length > 0 && (
        <>
          <h3 className="sub-title">After</h3>
          <Details items={changes(r.after)} />
        </>
      )}
      {r.considered?.machines?.map(
        (kind) =>
          kind.options.length > 0 && (
            <Options
              key={kind.label}
              title={`Compared: ${kind.label}`}
              options={kind.options}
            />
          ),
      )}
      {r.considered?.operators?.length > 0 && (
        <Options title="Compared: operators" options={r.considered.operators} />
      )}
    </Sheet>
  );
}
export function Automation() {
  const [params, setParams] = useSearchParams();
  const can = useAuth((s) => s.can);
  const [revision, setRevision] = useState(0);
  const [action, setAction] = useState(null);
  const [decision, setDecision] = useState(null);
  const refresh = () => setRevision((r) => r + 1);
  const overview = useApi(
    can('automation:read') ? '/automation/overview' : null,
    undefined,
    { revision },
  );
  useLive(refresh);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, []);
  const tabs = {
    queue: { label: 'Queue' },
    ...Object.fromEntries(
      Object.entries(automationTabs).filter(([, t]) => can(t.permission)),
    ),
  };
  const id = tabs[params.get('tab')] ? params.get('tab') : 'queue';
  const tab = tabs[id];
  const status = params.get('status');
  const state = overview.data;
  return (
    <>
      <PageHeader
        title="Automation"
        description="Requests are served in order of arrival. Every automatic decision is recorded with its reason."
      >
        {can('dispatch:write') && (
          <>
            <Button variant="outline" onClick={() => setAction(rainForm)}>
              <CloudRain size={16} />
              Stop for rain
            </Button>
            <Button variant="outline" onClick={() => setAction(absenceForm)}>
              <UserX size={16} />
              Record absence
            </Button>
          </>
        )}
        {can('automation:manage') && (
          <Button asChild>
            <Link to="/automation/settings">
              <Settings2 size={16} />
              Rules
            </Link>
          </Button>
        )}
      </PageHeader>
      {state && !state.active && (
        <p className="auto-note" role="status">
          <TriangleAlert size={18} />
          {state.available
            ? 'Automation is switched off. Requests are kept in order and people confirm and allocate them.'
            : 'Automation needs a MongoDB replica set. Until then every step is done by people.'}
        </p>
      )}
      {state?.active && !state.autoConfirm && (
        <p className="auto-note" role="status">
          <TriangleAlert size={18} />
          Automatic confirmation is off. New requests wait until someone
          confirms them.
        </p>
      )}
      {state && <Figures items={figures} counts={state} />}
      <div className="page-tabs">
        <Tabs
          label="Automation views"
          value={id}
          onChange={(next) => setParams(next === 'queue' ? {} : { tab: next })}
          items={Object.entries(tabs).map(([key, t]) => ({
            id: key,
            label: t.label,
          }))}
        />
      </div>
      {id === 'queue' ? (
        <Queue revision={revision} onChange={refresh} />
      ) : (
        <DataTable
          key={id + status}
          id={'automation-' + id}
          endpoint={'/operations/' + (tab.endpoint || id)}
          columns={tab.columns}
          filters={tab.filters}
          initial={status ? { status } : tab.initial}
          serverSearch={Boolean(tab.search)}
          searchLabel={tab.search}
          rowName={(row) => read(row, tab.columns[0].key) || 'record'}
          onOpen={id === 'activity' ? setDecision : undefined}
          rowActions={
            tab.rowActions &&
            ((row) =>
              tab.rowActions(row, can).map((a, i) => ({
                label: a.title,
                primary: i === 0,
                onSelect: () => setAction(a),
              })))
          }
          revision={revision}
          empty={tab.empty}
        />
      )}
      {decision && (
        <Decision run={decision} onClose={() => setDecision(null)} />
      )}
      {action && (
        <ActionForm
          key={action.title}
          action={action}
          onClose={() => setAction(null)}
          onSaved={refresh}
        />
      )}
    </>
  );
}
