import { useState } from 'react';
import { ListChecks } from 'lucide-react';
import { EmptyState } from '../../components/common';
import { Calendar } from './Calendar';
import { group, useJobs } from './jobView';
import { Freshness, Gate, JobCard } from './parts';
export function Jobs() {
  const jobs = useJobs();
  const [view, setView] = useState('list');
  const { current, returned, due, later, submitted, done, stopped } =
    group(jobs);
  const sections = [
    ['Needs correction', returned],
    ['Working now', current ? [current] : []],
    ['Due', due],
    ['Upcoming', later],
    ['Waiting for the farmer or the office', submitted],
    ['Finished', done],
    ['Cancelled or reassigned', stopped],
  ].filter(([, list]) => list.length);
  return (
    <>
      <h1>My jobs</h1>
      <Freshness />
      <Gate>
        <div className="op-views" role="group" aria-label="Show jobs as">
          {[
            ['list', 'List'],
            ['calendar', 'Calendar'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {view === 'calendar' ? (
          <Calendar jobs={jobs} />
        ) : sections.length ? (
          sections.map(([title, list]) => (
            <section key={title}>
              <h2>{title}</h2>
              {list.map((j) => (
                <JobCard key={j._id} job={j} />
              ))}
            </section>
          ))
        ) : (
          <EmptyState
            icon={ListChecks}
            title="No jobs yet"
            description="Jobs appear here when the office assigns them to you."
          />
        )}
      </Gate>
    </>
  );
}
