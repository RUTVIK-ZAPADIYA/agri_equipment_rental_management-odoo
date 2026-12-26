import { lazy, Suspense, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, Plus } from 'lucide-react';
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
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
} from '../components/ui/menu';
import { Tabs } from '../components/ui/tabs';
import { ScheduleChanges } from './operations/ScheduleChanges';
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
        short: a.short,
        primary: i === 0,
        onSelect: () => setChosen(a),
      }));
  // One button for the usual step of a tab; a longer list goes into a menu.
  const main = allowed.find((a) => a.url === '/operations/' + mainAction[tab]);
  const others = allowed.filter((a) => a !== main);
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
        {others.length > 1 ? (
          <Menu>
            <MenuTrigger asChild>
              <Button variant="outline">
                More actions
                <ChevronDown size={15} />
              </Button>
            </MenuTrigger>
            <MenuContent>
              {others.map((a) => (
                <MenuItem key={a.title} onSelect={() => setChosen(a)}>
                  {a.title}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
        ) : (
          others.map((a) => (
            <Button
              key={a.title}
              variant="outline"
              onClick={() => setChosen(a)}
            >
              <Plus size={16} />
              {a.title}
            </Button>
          ))
        )}
        {main && (
          <Button onClick={() => setChosen(main)}>
            <Plus size={16} />
            {main.title}
          </Button>
        )}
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
          <ScheduleChanges revision={revision} onDecide={setChosen} />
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
          actions={actions(open).map((a) => ({
            ...a,
            onSelect: () => {
              setOpen(null);
              a.onSelect();
            },
          }))}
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
