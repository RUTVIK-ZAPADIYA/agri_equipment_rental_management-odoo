import { Link } from 'react-router-dom';
import {
  CalendarDays,
  Check,
  HandCoins,
  Inbox,
  ListTodo,
  MessageCircleQuestion,
  Phone,
} from 'lucide-react';
import { EmptyState, Panel } from '../components/common';
import { QuickCreate } from '../components/shell/QuickCreate';
import { Button } from '../components/ui/button';
import { areas } from '../modules/operations';
import { bookingActions } from '../modules/bookings';
import { useAuth } from '../store/auth';
import { ago, datetime } from '../utils/format';
import { PortalPage } from './portalParts';
import { more } from './dashboard/widgets';
const greeting = (user) => `Hello, ${user.name.split(' ')[0]}`;
function Call({ farmer }) {
  return farmer?.phone ? (
    <Button size="icon" variant="outline" asChild>
      <a href={`tel:${farmer.phone}`} aria-label={`Call ${farmer.name}`}>
        <Phone size={16} />
      </a>
    </Button>
  ) : null;
}
function Queue({ title, count, rows, to, empty, icon, children }) {
  return (
    <Panel
      title={
        <>
          {title} <span className="count-pill">{count}</span>
        </>
      }
      flush
      actions={more(to)}
    >
      {rows.length ? (
        <ul className="queue">{rows.map(children)}</ul>
      ) : (
        <EmptyState
          icon={icon}
          title={empty}
          description="You are up to date."
        />
      )}
    </Panel>
  );
}
export function StaffDashboard() {
  const can = useAuth((s) => s.can);
  return (
    <PortalPage
      path="/portal/staff"
      title={greeting}
      actions={() => <QuickCreate />}
    >
      {({ data: { counts, lists }, run }) => {
        const taskRow = (t) => {
          const [complete, , take] = areas.tasks.rowActions('tasks', t);
          return (
            <li key={t._id}>
              <div>
                <strong>{t.title}</strong>
                <small>
                  {[
                    t.farmer?.name,
                    t.dueAt && `Due ${datetime(t.dueAt)}`,
                    !t.assignee && 'Not taken yet',
                  ]
                    .filter(Boolean)
                    .join(' · ') || ago(t.createdAt)}
                </small>
              </div>
              <Call farmer={t.farmer} />
              <Button
                size="sm"
                variant={t.assignee ? 'default' : 'outline'}
                onClick={() => run(t.assignee ? complete : take)}
              >
                {t.assignee ? (
                  <>
                    <Check size={15} /> Done
                  </>
                ) : (
                  'Take'
                )}
              </Button>
            </li>
          );
        };
        const bookingRow = (b) => {
          const confirm = bookingActions(b, can).find(
            (a) => a.label === 'Confirm',
          );
          return (
            <li key={b._id}>
              <div>
                <Link to={`/bookings?find=${b.number}&open=${b._id}`}>
                  <strong>{b.farmer?.name || 'Archived farmer'}</strong>
                </Link>
                <small>
                  {b.service?.name} · {datetime(b.startAt)}
                </small>
              </div>
              <Call farmer={b.farmer} />
              {confirm && (
                <Button size="sm" onClick={() => run(confirm.action)}>
                  Confirm
                </Button>
              )}
            </li>
          );
        };
        return (
          <div className="queues">
            {lists.requests && (
              <Queue
                title="Requests to confirm"
                count={counts.requests}
                rows={lists.requests}
                to="/bookings?status=Pending"
                icon={Inbox}
                empty="No requests are waiting"
              >
                {bookingRow}
              </Queue>
            )}
            {lists.tasks && (
              <Queue
                title="My tasks"
                count={counts.tasks}
                rows={lists.tasks}
                to="/tasks?status=Open"
                icon={ListTodo}
                empty="No open tasks"
              >
                {taskRow}
              </Queue>
            )}
            {lists.inquiries && (
              <Queue
                title="Farmer inquiries"
                count={counts.inquiries}
                rows={lists.inquiries}
                to="/tasks?status=Open"
                icon={MessageCircleQuestion}
                empty="No open inquiries"
              >
                {taskRow}
              </Queue>
            )}
            {lists.collections && (
              <Queue
                title="Payments to collect"
                count={counts.collections}
                rows={lists.collections}
                to="/billing?status=open"
                icon={HandCoins}
                empty="No collection tasks"
              >
                {taskRow}
              </Queue>
            )}
            {lists.upcoming && (
              <Queue
                title="Upcoming bookings"
                count={counts.upcoming}
                rows={lists.upcoming}
                to="/bookings?status=Confirmed"
                icon={CalendarDays}
                empty="No upcoming bookings"
              >
                {bookingRow}
              </Queue>
            )}
          </div>
        );
      }}
    </PortalPage>
  );
}
