import { useState } from 'react';
import { ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react';
import {
  ErrorState,
  Loading,
  Panel,
  EmptyState,
} from '../../components/common';
import { Button } from '../../components/ui/button';
import { Tabs } from '../../components/ui/tabs';
import { useApi, useAsync, useCollection } from '../../hooks/useApi';
import { api } from '../../services/api';
import { datetime, duration, time } from '../../utils/format';
import { priorities } from '../../modules/bookings';
const midnight = (value) => {
  const at = new Date(value);
  at.setHours(0, 0, 0, 0);
  return at;
};
const shift = (value, days) => {
  const at = new Date(value);
  at.setDate(at.getDate() + days);
  return at;
};
const blocked = ['Under Maintenance', 'Out of Service'];
/** Puts overlapping bars on separate lines and marks them as conflicts. */
function layLanes(slots) {
  const lanes = [];
  const placed = [...slots]
    .sort((a, b) => new Date(a.startAt) - new Date(b.startAt))
    .map((slot) => {
      let lane = lanes.findIndex((end) => end <= new Date(slot.startAt));
      if (lane < 0) lane = lanes.length;
      lanes[lane] = new Date(slot.endAt);
      return { slot, lane };
    });
  return { placed, count: Math.max(1, lanes.length) };
}
function useVillages(bookings) {
  const ids = Array.from(
    new Set((bookings || []).map((b) => b.farmer?._id).filter(Boolean)),
  );
  return useAsync(
    ids.length ? 'villages:' + ids.join() : null,
    async (signal) => {
      const farmers = await Promise.all(
        ids.map((id) =>
          api
            .get(`/farmers/${id}`, { signal })
            .then((r) => r.data.data)
            .catch(() => null),
        ),
      );
      return Object.fromEntries(
        farmers.filter(Boolean).map((f) => [f._id, f.village?.name]),
      );
    },
  );
}
function Queue({ queue, onAllocate, onOpen }) {
  const villages = useVillages(queue.data?.items);
  if (queue.error)
    return <ErrorState message={queue.error} retry={queue.reload} />;
  if (!queue.data) return <Loading rows={4} />;
  if (!queue.data.items.length)
    return (
      <EmptyState
        title="Everything is allocated"
        description="Confirmed bookings without a machine appear here."
      />
    );
  return (
    <ul className="queue">
      {queue.data.items.map((b) => (
        <li key={b._id}>
          <button type="button" onClick={() => onOpen(b)}>
            <strong>{b.farmer?.name || b.number}</strong>
            <span className={`priority p${b.priority ?? 2}`}>
              {priorities[b.priority ?? 2]}
            </span>
            <small>
              {[b.service?.name, villages.data?.[b.farmer?._id]]
                .filter(Boolean)
                .join(' · ')}
              <br />
              {datetime(b.startAt)} to {time(b.endAt)}
            </small>
          </button>
          <Button size="sm" onClick={() => onAllocate(b)}>
            Allocate
          </Button>
        </li>
      ))}
    </ul>
  );
}
export function DispatchBoard({ revision, onAllocate, onOpenBooking }) {
  const [kind, setKind] = useState('machines');
  const [span, setSpan] = useState('7');
  const [start, setStart] = useState(() => midnight(Date.now()));
  const [now] = useState(() => Date.now());
  const fresh = { revision };
  const queue = useApi('/bookings', { queue: 'true', limit: 15 }, fresh);
  const machines = useCollection('/equipment', {}, fresh);
  const people = useCollection('/operations/employees', {}, fresh);
  const machineSlots = useCollection('/operations/allocations', {}, fresh);
  const peopleSlots = useCollection('/operations/operators', {}, fresh);
  const length = Number(span);
  const end = shift(start, length);
  const bookings = useCollection(
    '/bookings',
    { from: start.toISOString(), to: end.toISOString() },
    { keep: true, revision },
  );
  const sources = [
    queue,
    machines,
    people,
    machineSlots,
    peopleSlots,
    bookings,
  ];
  const reloads = sources.map((s) => s.reload);
  const onMachines = kind === 'machines';
  const slots = (onMachines ? machineSlots : peopleSlots).data?.items;
  const rows = onMachines
    ? machines.data?.items.map((m) => ({
        id: m._id,
        name: m.name,
        note: `${m.code} · ${m.status}`,
        blocked: blocked.includes(m.status),
      }))
    : people.data?.items
        .filter((p) => p.jobTitle === 'Operator')
        .map((p) => ({
          id: p._id,
          name: p.name,
          note: p.active ? p.phone : 'Inactive',
          blocked: !p.active,
        }));
  const byBooking = new Map(
    (bookings.data?.items || []).map((b) => [b._id, b]),
  );
  const total = end - start;
  const left = (value) =>
    Math.max(0, Math.min(100, ((new Date(value) - start) / total) * 100));
  const days = Array.from({ length }, (_, i) => shift(start, i));
  const error = sources.find((s) => s.error);
  let conflicts = 0;
  const lines = rows?.map((row) => {
    const mine = (slots || []).filter(
      (s) =>
        s.status === 'Assigned' &&
        (s.equipment || s.employee)?._id === row.id &&
        new Date(s.endAt) > start &&
        new Date(s.startAt) < end,
    );
    const lanes = layLanes(mine);
    const clash =
      lanes.count > 1 ||
      (row.blocked && mine.some((s) => new Date(s.endAt) > now));
    if (clash) conflicts += 1;
    return { ...row, ...lanes, clash };
  });
  return (
    <div className="dispatch">
      <Panel
        title="Waiting for a machine"
        description="By priority, then start time"
        flush
      >
        <Queue queue={queue} onAllocate={onAllocate} onOpen={onOpenBooking} />
      </Panel>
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
          <h2 aria-live="polite">
            {start.toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
            })}
            {length > 1 &&
              ` – ${shift(end, -1).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`}
          </h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setStart(midnight(Date.now()))}
          >
            Today
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Earlier"
            onClick={() => setStart(shift(start, -length))}
          >
            <ChevronLeft size={16} />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Later"
            onClick={() => setStart(shift(start, length))}
          >
            <ChevronRight size={16} />
          </Button>
        </header>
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
            retry={() => reloads.forEach((r) => r())}
          />
        ) : !lines || !slots ? (
          <Loading rows={7} />
        ) : !lines.length ? (
          <EmptyState
            title={onMachines ? 'No machines yet' : 'No operators yet'}
            description={
              onMachines
                ? 'Add equipment to plan its work here.'
                : 'Add an employee with the Operator position.'
            }
          />
        ) : (
          <div
            className="board-scroll"
            tabIndex={0}
            role="group"
            aria-label="Schedule, scrollable"
          >
            <div className="board-grid" style={{ '--days': length }}>
              <div className="board-row board-days">
                <span />
                <div>
                  {length === 1
                    ? ['12 am', '4 am', '8 am', '12 pm', '4 pm', '8 pm'].map(
                        (h) => <span key={h}>{h}</span>,
                      )
                    : days.map((d) => (
                        <span
                          key={+d}
                          className={+d === +midnight(now) ? 'today' : ''}
                        >
                          {d.toLocaleDateString('en-IN', {
                            weekday: 'short',
                            day: 'numeric',
                          })}
                        </span>
                      ))}
                </div>
              </div>
              {lines.map((row) => (
                <div className="board-row" key={row.id}>
                  <span className={row.blocked ? 'blocked' : ''}>
                    <strong>
                      {row.name}
                      {row.clash && (
                        <TriangleAlert size={14} aria-label="Needs attention" />
                      )}
                    </strong>
                    <small>{row.note}</small>
                  </span>
                  <div
                    className={row.blocked ? 'unavailable' : ''}
                    style={{ height: row.count * 34 + 12 }}
                  >
                    {now > start && now < end && (
                      <i className="now" style={{ left: left(now) + '%' }} />
                    )}
                    {row.placed.map(({ slot, lane }) => {
                      const booking = byBooking.get(slot.booking?._id);
                      const travel = slot.travelMinutes
                        ? Math.min(
                            90,
                            ((slot.travelMinutes * 60000) /
                              (new Date(slot.endAt) - new Date(slot.startAt))) *
                              100,
                          )
                        : 0;
                      const text = `${slot.booking?.number || 'Booking'}${booking?.farmer ? ' · ' + booking.farmer.name : ''}`;
                      return (
                        <button
                          type="button"
                          key={slot._id}
                          className={`slot ${row.clash ? 'clash' : ''}`}
                          style={{
                            left: left(slot.startAt) + '%',
                            width:
                              Math.max(
                                0.8,
                                left(slot.endAt) - left(slot.startAt),
                              ) + '%',
                            top: 6 + lane * 34,
                            '--travel': travel + '%',
                          }}
                          aria-label={text}
                          title={`${text}\n${datetime(slot.startAt)} to ${datetime(slot.endAt)}${slot.travelMinutes ? `\nIncludes ${duration(slot.travelMinutes)} travel` : ''}`}
                          disabled={!booking}
                          onClick={() => onOpenBooking(booking)}
                        >
                          <span>{text}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
