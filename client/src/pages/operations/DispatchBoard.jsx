import { useEffect, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CloudRain,
  TriangleAlert,
  UserX,
} from 'lucide-react';
import {
  Badge,
  EmptyState,
  ErrorState,
  Loading,
  Panel,
} from '../../components/common';
import { Button } from '../../components/ui/button';
import { Tabs } from '../../components/ui/tabs';
import { useApi, useCollection } from '../../hooks/useApi';
import { automationTabs } from '../../modules/automation';
import { priorities } from '../../modules/bookings';
import { datetime, duration, plural } from '../../utils/format';
import {
  dayColumns,
  hoursShown,
  layLanes,
  midnight,
  overlapping,
  shift,
  stateOf,
  visibleSlots,
} from './schedule';
const blocked = ['Under Maintenance', 'Out of Service'];
/** 8 am, or 8:30 am: short enough for a day column. */
const clock = (value) =>
  new Date(value)
    .toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
    .replace(':00', '');
const dayName = (value, options) =>
  new Date(value).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...options,
  });
/** Confirmed bookings without a machine. Not shown when there are none. */
function Queue({ queue, onAllocate, onOpen }) {
  if (queue.error)
    return <ErrorState message={queue.error} retry={queue.reload} />;
  if (!queue.data?.items.length) return null;
  return (
    <Panel
      className="waiting"
      title="Waiting for a machine"
      actions={<span className="count-pill">{queue.data.items.length}</span>}
      flush
    >
      <ul className="queue">
        {queue.data.items.map((b) => (
          <li key={b._id}>
            <button type="button" onClick={() => onOpen(b)}>
              <strong>{b.farmer?.name || b.number}</strong>
              {(b.priority ?? 2) < 2 && (
                <span className={`priority p${b.priority}`}>
                  {priorities[b.priority]}
                </span>
              )}
              <small>
                {[b.service?.name, b.farmer?.village?.name]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
              <small>
                {datetime(b.startAt)} ·{' '}
                {plural(b.quantity, b.rateUnit.toLowerCase())}
              </small>
            </button>
            <Button size="sm" onClick={() => onAllocate(b)}>
              Allocate
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
/** Absences and rain that still hold work back, each with the way to end it. */
function Disruptions({ items, onDecide }) {
  if (!items.length) return null;
  return (
    <ul className="disruptions">
      {items.map((d) => {
        const Icon = d.kind === 'Rain' ? CloudRain : UserX;
        return (
          <li key={d._id}>
            <Icon size={16} />
            <span>
              <strong>
                {d.kind === 'Rain'
                  ? `Rain · ${d.village?.name || 'whole area'}`
                  : `${d.employee?.name || 'Operator'} is away`}
              </strong>{' '}
              {datetime(d.startAt)} to {datetime(d.endAt)} · {d.reason}
            </span>
            {automationTabs.disruptions.rowActions(d).map((a) => (
              <Button
                key={a.title}
                size="sm"
                variant="outline"
                onClick={() => onDecide(a)}
              >
                {a.title}
              </Button>
            ))}
          </li>
        );
      })}
    </ul>
  );
}
function Slot({ slot, booking, state, style, onOpen }) {
  const farmer = booking?.farmer?.name || slot.booking?.number || 'Booking';
  const place = booking?.farmer?.village?.name;
  const sameDay = +midnight(slot.startAt) === +midnight(slot.endAt);
  const hours = sameDay
    ? // One am or pm is enough when both are the same.
      `${clock(slot.startAt)} – ${clock(slot.endAt)}`.replace(
        /^(\S+) ([ap]m)(?= – \S+ \2$)/,
        '$1',
      )
    : `${dayName(slot.startAt, { month: undefined, weekday: 'short' })}, ${clock(slot.startAt)} – ${dayName(slot.endAt, { month: undefined, weekday: 'short' })}, ${clock(slot.endAt)}`;
  const flagged = ['late', 'clash'].includes(state.tone);
  const details = [
    [slot.booking?.number, booking?.service?.name].filter(Boolean).join(' · '),
    [farmer, place].filter(Boolean).join(', '),
    `${datetime(slot.startAt)} to ${datetime(slot.endAt)}`,
    slot.travelMinutes && `Includes ${duration(slot.travelMinutes)} travel`,
    state.label,
  ].filter(Boolean);
  return (
    <button
      type="button"
      className={`slot ${state.tone}`}
      style={style}
      aria-label={details.join(', ')}
      title={details.join('\n')}
      disabled={!booking}
      onClick={() => onOpen(booking)}
    >
      <span className="slot-time">
        {state.tone === 'done' && <Check size={12} />} {hours}
      </span>
      <strong>{farmer}</strong>
      {flagged ? (
        <em>
          <TriangleAlert size={12} /> {state.label}
        </em>
      ) : (
        place && <small>{place}</small>
      )}
    </button>
  );
}
const legend = [
  ['planned', 'Planned'],
  ['running', 'In progress'],
  ['done', 'Finished'],
  ['late', 'Late'],
  ['clash', 'Conflict'],
];
/** Rows without work, as one short list instead of empty lines. */
function Idle({ title, rows }) {
  if (!rows.length) return null;
  return (
    <div>
      <h3>
        {title} <span className="count-pill">{rows.length}</span>
      </h3>
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            {r.name} {r.code && <small>{r.code}</small>}
            {r.blocked && <Badge>{r.reason}</Badge>}
          </li>
        ))}
      </ul>
    </div>
  );
}
export function DispatchBoard({
  revision,
  onAllocate,
  onOpenBooking,
  onDecide,
}) {
  const [kind, setKind] = useState('machines');
  // Seven columns do not fit a phone.
  const [span, setSpan] = useState(() => (window.innerWidth < 720 ? '1' : '7'));
  const [start, setStart] = useState(() => midnight(Date.now()));
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const fresh = { revision };
  const queue = useApi('/bookings', { queue: 'true', limit: 100 }, fresh);
  const machines = useCollection('/equipment', {}, fresh);
  const people = useCollection('/operations/employees', {}, fresh);
  const machineSlots = useCollection('/operations/allocations', {}, fresh);
  const peopleSlots = useCollection('/operations/operators', {}, fresh);
  const disruptions = useCollection('/operations/disruptions', {}, fresh);
  const length = Number(span);
  const end = shift(start, length);
  const bookings = useCollection(
    '/bookings',
    { from: start.toISOString(), to: end.toISOString() },
    { keep: true, revision },
  );
  const sources = [
    machines,
    people,
    machineSlots,
    peopleSlots,
    disruptions,
    bookings,
  ];
  const error = sources.find((s) => s.error);
  const onMachines = kind === 'machines';
  const byBooking = new Map(
    (bookings.data?.items || []).map((b) => [b._id, b]),
  );
  const inRange = (s) => new Date(s.endAt) > start && new Date(s.startAt) < end;
  const all = (onMachines ? machineSlots : peopleSlots).data?.items;
  const slots = visibleSlots(all || [], byBooking).filter(inRange);
  const active = (disruptions.data?.items || []).filter(
    (d) => d.status === 'Active',
  );
  const rows = onMachines
    ? machines.data?.items.map((m) => ({
        id: m._id,
        name: m.name,
        code: m.code,
        blocked: blocked.includes(m.status),
        reason: m.status,
      }))
    : people.data?.items
        .filter((p) => p.jobTitle === 'Operator')
        .map((p) => ({
          id: p._id,
          name: p.name,
          code: p.phone,
          blocked: !p.active,
          reason: 'Inactive',
        }));
  rows?.sort((a, b) =>
    onMachines
      ? a.code.localeCompare(b.code, 'en', { numeric: true })
      : a.name.localeCompare(b.name),
  );
  const days = Array.from({ length }, (_, i) => shift(start, i));
  const week = length > 1;
  const hours = hoursShown(slots, start);
  const hourCount = hours.to - hours.from;
  const across = (value) =>
    Math.max(
      0,
      Math.min(
        100,
        (((new Date(value) - start) / 3600000 - hours.from) / hourCount) * 100,
      ),
    );
  // Where something lies: day columns in the week, a share of the hours in a day.
  const extent = (s) =>
    week
      ? dayColumns(s.startAt, s.endAt, days)
      : { from: across(s.startAt), to: across(s.endAt) };
  const lines = (rows || []).map((row) => {
    const mine = slots.filter(
      (s) => (s.equipment || s.employee)?._id === row.id,
    );
    const clashes = overlapping(mine);
    const away = onMachines
      ? []
      : active.filter((d) => d.employee?._id === row.id && inRange(d));
    const items = [
      ...mine.map((slot) => {
        const booking = byBooking.get(slot.booking?._id);
        const state = stateOf(slot, booking, now);
        const planned = state.tone === 'planned' || state.tone === 'late';
        const label = clashes.has(slot._id)
          ? 'Overlap'
          : row.blocked && planned
            ? row.reason
            : planned &&
                away.some(
                  (d) =>
                    new Date(d.startAt) < new Date(slot.endAt) &&
                    new Date(slot.startAt) < new Date(d.endAt),
                )
              ? 'Away then'
              : null;
        return {
          ...extent(slot),
          at: +new Date(slot.startAt),
          slot,
          booking,
          state: label ? { tone: 'clash', label } : state,
        };
      }),
      ...away.map((d) => ({ ...extent(d), at: +new Date(d.startAt), away: d })),
    ];
    return { ...row, ...layLanes(items), busy: items.length > 0 };
  });
  const busy = lines.filter((l) => l.busy);
  const items = busy.flatMap((l) => l.placed).filter((i) => i.slot);
  const conflicts = busy.filter((l) =>
    l.placed.some((i) => i.state?.tone === 'clash'),
  ).length;
  const tones = new Set(items.map((i) => i.state.tone));
  const today = +midnight(now);
  const ready = rows && all && disruptions.data && bookings.data;
  const period = week ? 'week' : 'day';
  const ticks = Array.from(
    { length: hourCount / 2 },
    (_, i) => new Date(+start + (hours.from + i * 2) * 3600000),
  );
  const place = (item) =>
    week
      ? {
          gridColumn: `${item.from + 1} / ${item.to + 1}`,
          gridRow: item.lane + 1,
        }
      : {
          left: item.from + '%',
          width: Math.max(1, item.to - item.from) + '%',
          top: 6 + item.lane * 62,
        };
  return (
    <>
      <Queue queue={queue} onAllocate={onAllocate} onOpen={onOpenBooking} />
      <section className="panel board" aria-label="Schedule">
        <header>
          <Tabs
            kind="segmented"
            label="Show"
            value={kind}
            onChange={setKind}
            items={[
              { id: 'machines', label: 'Machines' },
              { id: 'people', label: 'Operators' },
            ]}
          />
          <h2 aria-live="polite">
            {week
              ? `${dayName(start)} – ${dayName(shift(end, -1))}`
              : dayName(start, { weekday: 'long' })}
          </h2>
          {queue.data && !queue.data.items.length && (
            <span className="all-set">
              <CircleCheck size={15} /> All confirmed bookings allocated
            </span>
          )}
          <Tabs
            kind="segmented"
            label="Period"
            value={span}
            onChange={setSpan}
            items={[
              { id: '1', label: 'Day' },
              { id: '7', label: 'Week' },
            ]}
          />
          <div className="board-nav">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={`Previous ${period}`}
              onClick={() => setStart(shift(start, -length))}
            >
              <ChevronLeft size={16} />
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={+start === today}
              onClick={() => setStart(midnight(Date.now()))}
            >
              Today
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={`Next ${period}`}
              onClick={() => setStart(shift(start, length))}
            >
              <ChevronRight size={16} />
            </Button>
          </div>
        </header>
        <Disruptions
          items={active.filter((d) => new Date(d.endAt) > now)}
          onDecide={onDecide}
        />
        {conflicts > 0 && (
          <p className="table-note">
            <TriangleAlert size={15} /> {conflicts}{' '}
            {conflicts === 1 ? 'row needs' : 'rows need'} attention: overlapping
            work, or work planned while unavailable.
          </p>
        )}
        {error ? (
          <ErrorState
            message={error.error}
            retry={() => sources.forEach((s) => s.reload())}
          />
        ) : !ready ? (
          <Loading rows={7} />
        ) : !rows.length ? (
          <EmptyState
            title={onMachines ? 'No machines yet' : 'No operators yet'}
            description={
              onMachines
                ? 'Add equipment to plan its work here.'
                : 'Add an employee with the Operator position.'
            }
          />
        ) : (
          <>
            {busy.length ? (
              <div
                className="board-scroll"
                tabIndex={0}
                role="group"
                aria-label="Schedule, scrollable"
              >
                <div
                  className={`board-grid ${period}`}
                  style={{ '--columns': week ? length : hourCount / 2 }}
                >
                  <div className="board-row board-days">
                    <span>{onMachines ? 'Machine' : 'Operator'}</span>
                    <div>
                      {week
                        ? days.map((d) => (
                            <span
                              key={+d}
                              className={+d === today ? 'today' : ''}
                            >
                              {dayName(d, {
                                weekday: 'short',
                                month: undefined,
                              })}
                            </span>
                          ))
                        : ticks.map((t) => (
                            <span key={+t}>
                              {t.toLocaleTimeString('en-IN', {
                                hour: 'numeric',
                              })}
                            </span>
                          ))}
                    </div>
                  </div>
                  {busy.map((row) => (
                    <div className="board-row" key={row.id}>
                      <span>
                        <strong>{row.name}</strong>
                        <small className={row.blocked ? 'blocked' : ''}>
                          {[row.code, row.blocked && row.reason]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </span>
                      <div
                        style={
                          week ? undefined : { height: row.count * 62 + 8 }
                        }
                      >
                        {week &&
                          days.map(
                            (d, i) =>
                              +d === today && (
                                <i
                                  key="today"
                                  className="today-column"
                                  style={{ gridColumn: `${i + 1} / ${i + 2}` }}
                                />
                              ),
                          )}
                        {!week &&
                          +start === today &&
                          across(now) > 0 &&
                          across(now) < 100 && (
                            <i
                              className="now"
                              style={{ left: across(now) + '%' }}
                            />
                          )}
                        {row.placed.map((item) =>
                          item.away ? (
                            <p
                              key={item.away._id}
                              className="slot away"
                              style={place(item)}
                              title={item.away.reason}
                            >
                              <strong>Away</strong>
                              <small>{item.away.reason}</small>
                            </p>
                          ) : (
                            <Slot
                              key={item.slot._id}
                              {...item}
                              style={place(item)}
                              onOpen={onOpenBooking}
                            />
                          ),
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyState
                title={`No work this ${period}`}
                description="Allocated bookings appear here with their times."
              />
            )}
            <div className="idle">
              <Idle
                title={`Free all ${period}`}
                rows={lines.filter((l) => !l.busy && !l.blocked)}
              />
              <Idle
                title="Unavailable"
                rows={lines.filter((l) => !l.busy && l.blocked)}
              />
            </div>
            {tones.size > 1 && (
              <div className="legend">
                {legend
                  .filter(([tone]) => tones.has(tone))
                  .map(([tone, label]) => (
                    <span key={tone}>
                      <i className={`slot-key ${tone}`} /> {label}
                    </span>
                  ))}
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
