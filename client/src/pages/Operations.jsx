import { lazy, Suspense, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { areas } from '../modules/operations';
import { views } from '../modules/views';
import { bookingActions } from '../modules/bookings';
import { useAuth } from '../store/auth';
import { Loading, PageHeader } from '../components/common';
import { ActionForm } from '../components/ActionForm';
import { BookingSheet } from '../components/BookingSheet';
import { DataTable } from '../components/table/DataTable';
import { read } from '../components/table/columns';
import { Button } from '../components/ui/button';
import { Tabs } from '../components/ui/tabs';
import { Summary } from './operations/Summary';
import { OperationSheet } from './operations/RecordSheets';
const DispatchBoard = lazy(() =>
  import('./operations/DispatchBoard').then((m) => ({
    default: m.DispatchBoard,
  })),
);
// Which header action belongs to which tab; the rest stay available under it.
const mainAction = {
  expenses: 'expense',
  attendanceLog: 'attendance',
  employees: 'employee',
  tasks: 'task',
  repairs: 'maintenance',
  serviceDue: 'maintenance',
  parts: 'part',
  lowStock: 'part',
  fuelLog: 'fuel',
};
export function Operations({ area }) {
  const config = areas[area];
  const can = useAuth((s) => s.can);
  const role = useAuth((s) => s.user.role);
  const [params, setParams] = useSearchParams();
  const tabs = config.tabs.filter(
    (t) => !views[t].permission || can(views[t].permission),
  );
  const tab = tabs.includes(params.get('tab')) ? params.get('tab') : tabs[0];
  const view = views[tab];
  const [open, setOpen] = useState(null);
  const [booking, setBooking] = useState(null);
  const [revision, setRevision] = useState(0);
  const [chosen, setChosen] = useState(null);
  const allowed = (config.actions || []).filter(
    (a) => !a.permission || can(a.permission),
  );
  const linked = allowed.find((a) =>
    a.url.endsWith('/' + params.get('action')),
  );
  const action = chosen || linked;
  const refresh = () => setRevision((r) => r + 1);
  const withoutLinks = () => {
    const next = new URLSearchParams(params);
    for (const key of ['action', 'find', 'open', 'status']) next.delete(key);
    return next;
  };
  const closeAction = () => {
    setChosen(null);
    if (params.get('action')) setParams(withoutLinks(), { replace: true });
  };
  const actions = (row) =>
    (config.rowActions?.(tab, row) || [])
      .filter(
        (a) =>
          (!a.permission || can(a.permission)) && (!a.only || a.only === role),
      )
      .map((a, i) => ({
        label: a.title,
        primary: i === 0,
        onSelect: () => setChosen(a),
      }));
  const preferred = '/operations/' + mainAction[tab];
  const allocate = (b) =>
    setChosen(
      bookingActions(b, can).find((a) => a.label === 'Allocate').action,
    );
  const title =
    area === 'accounts' && tab === 'employees' ? 'Pay rates' : view.title;
  const filterStatus = params.get('status');
  return (
    <>
      <PageHeader title={title} description={view.description}>
        {[...allowed]
          .sort((a, b) => (a.url === preferred) - (b.url === preferred))
          .map((a) => (
            <Button
              key={a.title}
              variant={a.url === preferred ? 'default' : 'outline'}
              onClick={() => setChosen(a)}
            >
              <Plus size={16} />
              {a.title}
            </Button>
          ))}
      </PageHeader>
      <Summary area={area} revision={revision} />
      {tabs.length > 1 && (
        <div className="page-tabs">
          <Tabs
            label={config.title}
            value={tab}
            onChange={(next) =>
              setParams(next === tabs[0] ? {} : { tab: next })
            }
            items={tabs.map((t) => ({ id: t, label: views[t].label }))}
          />
        </div>
      )}
      {tab === 'board' ? (
        <Suspense fallback={<Loading rows={7} />}>
          <DispatchBoard
            revision={revision}
            onAllocate={allocate}
            onOpenBooking={setBooking}
          />
        </Suspense>
      ) : (
        <DataTable
          key={tab + filterStatus + params.get('find')}
          id={area + '-' + tab}
          endpoint={'/operations/' + tab}
          columns={view.columns}
          filters={view.filters}
          initial={filterStatus ? { status: filterStatus } : undefined}
          find={params.get('find') || ''}
          openId={params.get('open')}
          serverSearch={Boolean(view.server)}
          searchLabel={view.search}
          rowName={(row) => read(row, view.columns[0].key) || 'record'}
          onOpen={setOpen}
          rowActions={
            config.rowActions &&
            [
              'employees',
              'attendanceLog',
              'repairs',
              'parts',
              'lowStock',
              'deposits',
              'invoices',
              'jobs',
              'tasks',
              'partRequests',
            ].includes(tab)
              ? actions
              : undefined
          }
          revision={revision}
          empty={view.empty}
        />
      )}
      {open && (
        <OperationSheet
          tab={tab}
          row={open}
          onClose={() => setOpen(null)}
          onChange={refresh}
          footer={
            actions(open).length > 0 && (
              <>
                {actions(open)
                  .reverse()
                  .map((a) => (
                    <Button
                      key={a.label}
                      variant={a.primary ? 'default' : 'outline'}
                      onClick={() => {
                        setOpen(null);
                        a.onSelect();
                      }}
                    >
                      {a.label}
                    </Button>
                  ))}
              </>
            )
          }
        />
      )}
      {booking && (
        <BookingSheet
          booking={booking}
          onClose={() => setBooking(null)}
          onSaved={refresh}
        />
      )}
      {action && (
        <ActionForm
          key={action.title}
          action={action}
          onClose={closeAction}
          onSaved={refresh}
        />
      )}
    </>
  );
}
