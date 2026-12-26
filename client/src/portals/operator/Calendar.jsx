import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { plural } from '../../utils/format';
import { daysOf, monthGrid } from './jobView';
import { JobCard } from './parts';
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const long = (day) =>
  day.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
/** A month of duties. Works from the jobs on the phone, so it opens offline. */
export function Calendar({ jobs }) {
  const [day, setDay] = useState(() => new Date());
  const [month, setMonth] = useState(() => new Date());
  const byDay = daysOf(jobs);
  const chosen = byDay.get(day.toDateString()) || [];
  const today = new Date().toDateString();
  const move = (by) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  return (
    <>
      <div className="op-month">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => move(-1)}
        >
          <ChevronLeft size={22} />
        </button>
        <h2 aria-live="polite">
          {month.toLocaleDateString('en-IN', {
            month: 'long',
            year: 'numeric',
          })}
        </h2>
        <button type="button" aria-label="Next month" onClick={() => move(1)}>
          <ChevronRight size={22} />
        </button>
      </div>
      <div className="op-days">
        {weekdays.map((name) => (
          <small key={name} aria-hidden="true">
            {name}
          </small>
        ))}
        {monthGrid(month).map((d) => {
          const key = d.toDateString();
          const count = byDay.get(key)?.length || 0;
          return (
            <button
              key={key}
              type="button"
              className={[
                d.getMonth() !== month.getMonth() && 'other',
                key === today && 'today',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-pressed={key === day.toDateString()}
              aria-label={`${long(d)}${count ? `, ${plural(count, 'job')}` : ''}`}
              onClick={() => setDay(d)}
            >
              {d.getDate()}
              {count > 0 && <b aria-hidden="true">{count}</b>}
            </button>
          );
        })}
      </div>
      <section>
        <h2>{long(day)}</h2>
        {chosen.length ? (
          chosen.map((j) => <JobCard key={j._id} job={j} />)
        ) : (
          <p className="op-hint">No jobs on this day.</p>
        )}
      </section>
    </>
  );
}
