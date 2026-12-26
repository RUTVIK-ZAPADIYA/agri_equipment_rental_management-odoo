import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Boxes,
  CalendarClock,
  CircleCheck,
  OctagonAlert,
  Siren,
  TimerOff,
  Wrench,
} from 'lucide-react';
import { Badge, EmptyState, Panel } from '../components/common';
import { Button } from '../components/ui/button';
import { areas, breakdownForm, ref } from '../modules/operations';
import { useAuth } from '../store/auth';
import { ago, date, number } from '../utils/format';
import { OperationSheet } from './operations/RecordSheets';
import { Figures, PortalPage } from './portalParts';
import { more } from './dashboard/widgets';
const figures = [
  ['reports', 'Breakdown reports', '/maintenance?status=Reported', Siren, true],
  ['assigned', 'My repairs', '/maintenance', Wrench],
  ['overdue', 'Overdue service', '/maintenance?tab=serviceDue', TimerOff, true],
  ['machines', 'Machines down', '/equipment', OctagonAlert],
  ['lowParts', 'Parts running low', '/parts', Boxes],
].map(([key, label, to, icon, alert]) => ({ key, label, to, icon, alert }));
export function MechanicDashboard() {
  const can = useAuth((s) => s.can);
  const role = useAuth((s) => s.user.role);
  const [open, setOpen] = useState(null);
  const actionsFor = (record) =>
    areas.maintenance
      .rowActions('repairs', record)
      .filter(
        (a) =>
          (!a.permission || can(a.permission)) && (!a.only || a.only === role),
      );
  return (
    <PortalPage
      path="/portal/mechanic"
      title="Workshop"
      description="New breakdowns first, then your repairs in order."
      actions={(run) =>
        can('maintenance:report') && (
          <Button
            variant="outline"
            onClick={() =>
              run(breakdownForm([ref('equipment', 'Equipment', 'equipment')]))
            }
          >
            <Siren size={16} />
            Report a breakdown
          </Button>
        )
      }
    >
      {({ data: { linked, counts, lists }, run }) => {
        const card = (record) => {
          const actions = actionsFor(record);
          return (
            <article className="repair-card" key={record._id}>
              <header>
                <div>
                  <strong>{record.equipment?.name}</strong>
                  <small>
                    {record.equipment?.code} ·{' '}
                    {number(record.equipment?.engineHours)} h
                    {record.equipment?.currentLocation &&
                      ` · ${record.equipment.currentLocation}`}
                  </small>
                </div>
                <Badge>{record.status}</Badge>
              </header>
              <p>{record.description}</p>
              <small>
                {[
                  record.machineDown && 'Cannot be used',
                  record.reportedBy && `Reported by ${record.reportedBy.name}`,
                  record.dueAt && `Due ${date(record.dueAt)}`,
                  record.dueHours && `Due at ${number(record.dueHours)} h`,
                  ago(record.createdAt),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
              {record.status === 'In Progress' && record.reviewNote && (
                <p className="review-note">Returned: {record.reviewNote}</p>
              )}
              <footer>
                {actions.map((a, i) => (
                  <Button
                    key={a.title}
                    variant={
                      i === (record.status === 'In Progress' ? 3 : 0)
                        ? 'default'
                        : 'outline'
                    }
                    onClick={() => run(a)}
                  >
                    {a.title}
                  </Button>
                ))}
                <Button variant="ghost" onClick={() => setOpen(record)}>
                  Details
                </Button>
              </footer>
            </article>
          );
        };
        return (
          <>
            {!linked && (
              <p className="form-error" role="alert">
                Your account is not linked to a mechanic record yet, so repairs
                cannot be assigned to you. Ask the business owner to link it.
              </p>
            )}
            <Figures items={figures} counts={counts} />
            {lists.reports.length > 0 && (
              <section>
                <h2 className="section-title">New breakdown reports</h2>
                <div className="repair-cards">{lists.reports.map(card)}</div>
              </section>
            )}
            <section>
              <h2 className="section-title">My repairs</h2>
              {lists.assigned.length ? (
                <div className="repair-cards">{lists.assigned.map(card)}</div>
              ) : (
                <Panel>
                  <EmptyState
                    icon={CircleCheck}
                    title="No repairs assigned"
                    description="Accept a breakdown report or wait for an assignment."
                  />
                </Panel>
              )}
            </section>
            <div className="queues">
              <Panel title="Upcoming service" flush>
                {lists.upcoming.length ? (
                  <ul className="queue">
                    {lists.upcoming.map((r) => (
                      <li key={r._id}>
                        <div>
                          <strong>{r.equipment?.name}</strong>
                          <small>
                            {r.description} ·{' '}
                            {r.dueAt
                              ? date(r.dueAt)
                              : `at ${number(r.dueHours)} h`}
                          </small>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    icon={CalendarClock}
                    title="Nothing is planned"
                    description="Planned services appear here before they are due."
                  />
                )}
              </Panel>
              <Panel title="Machines out of the fleet" flush>
                {lists.machines.length ? (
                  <ul className="queue">
                    {lists.machines.map((m) => (
                      <li key={m._id}>
                        <div>
                          <Link to={`/equipment/${m._id}`}>
                            <strong>{m.name}</strong>
                          </Link>
                          <small>
                            {m.code}
                            {m.currentLocation && ` · ${m.currentLocation}`}
                          </small>
                        </div>
                        <Badge>{m.status}</Badge>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    icon={CircleCheck}
                    title="All machines are working"
                    description="Machines under repair are listed here."
                  />
                )}
              </Panel>
              <Panel title="Parts running low" flush actions={more('/parts')}>
                {lists.parts.length ? (
                  <ul className="queue">
                    {lists.parts.map((p) => (
                      <li key={p._id}>
                        <div>
                          <strong>{p.name}</strong>
                          <small>{p.sku}</small>
                        </div>
                        <span>{p.stock} left</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    icon={Boxes}
                    title="Shelves are stocked"
                    description="Parts at their reorder level appear here."
                  />
                )}
              </Panel>
            </div>
            {open && (
              <OperationSheet
                tab="repairs"
                row={open}
                onClose={() => setOpen(null)}
              />
            )}
          </>
        );
      }}
    </PortalPage>
  );
}
