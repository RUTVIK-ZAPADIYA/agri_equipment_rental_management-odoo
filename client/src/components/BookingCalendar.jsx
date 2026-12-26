import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCollection } from '../hooks/useApi';
import { ErrorState } from './common';
import { Button } from './ui/button';
import { time } from '../utils/format';
const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const slug = (s) => s.toLowerCase().replaceAll(' ', '-');
/** Month view. A booking appears on the day it starts. */
export function BookingCalendar({ onOpen, revision }) {
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const [expanded, setExpanded] = useState(null);
  const first = new Date(month);
  first.setDate(1 - ((month.getDay() + 6) % 7));
  const days = Array.from(
    { length: 42 },
    (_, i) =>
      new Date(first.getFullYear(), first.getMonth(), first.getDate() + i),
  );
  const end = new Date(days[41]);
  end.setDate(end.getDate() + 1);
  const { data, error, loading, reload } = useCollection(
    '/bookings',
    { from: days[0].toISOString(), to: end.toISOString() },
    { keep: true, revision },
  );
  const byDay = new Map();
  for (const b of data?.items || []) {
    const day = key(new Date(b.startAt));
    byDay.set(day, [...(byDay.get(day) || []), b]);
  }
  const move = (by) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const now = key(new Date());
  return (
    <section className="panel calendar" aria-busy={loading}>
      <header>
        <h2 aria-live="polite">
          {month.toLocaleDateString('en-IN', {
            month: 'long',
            year: 'numeric',
          })}
        </h2>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            setMonth(
              new Date(new Date().getFullYear(), new Date().getMonth(), 1),
            )
          }
        >
          Today
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Previous month"
          onClick={() => move(-1)}
        >
          <ChevronLeft size={16} />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Next month"
          onClick={() => move(1)}
        >
          <ChevronRight size={16} />
        </Button>
      </header>
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : (
        <div className="calendar-grid">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
            <span key={d} className="weekday">
              {d}
            </span>
          ))}
          {days.map((d) => {
            const id = key(d);
            const list = byDay.get(id) || [];
            const shown = expanded === id ? list : list.slice(0, 3);
            return (
              <div
                key={id}
                className={`cal-day ${d.getMonth() === month.getMonth() ? '' : 'outside'} ${id === now ? 'today' : ''} ${list.length ? '' : 'free'}`}
              >
                <time dateTime={d.toLocaleDateString('en-CA')}>
                  <span>
                    {d.toLocaleDateString('en-IN', { weekday: 'short' })}{' '}
                  </span>
                  {d.getDate()}
                </time>
                {shown.map((b) => (
                  <button
                    type="button"
                    key={b._id}
                    className={`event ${slug(b.status)}`}
                    onClick={() => onOpen(b)}
                    title={`${b.number} · ${b.status}`}
                  >
                    <b>{time(b.startAt)}</b> {b.farmer?.name || b.number}
                    <span className="sr-only">
                      , {b.service?.name}, {b.status}
                    </span>
                  </button>
                ))}
                {list.length > shown.length && (
                  <button
                    type="button"
                    className="more-events"
                    onClick={() => setExpanded(id)}
                  >
                    {list.length - shown.length} more
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      <footer className="legend">
        {['Pending', 'Confirmed', 'In Progress', 'Completed', 'Cancelled'].map(
          (s) => (
            <span key={s}>
              <i className={`event ${slug(s)}`} />
              {s}
            </span>
          ),
        )}
      </footer>
    </section>
  );
}
