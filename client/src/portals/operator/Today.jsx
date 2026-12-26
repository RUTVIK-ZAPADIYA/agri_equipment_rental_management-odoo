import { Link } from 'react-router-dom';
import { CircleCheck, CloudUpload, Tractor } from 'lucide-react';
import { EmptyState } from '../../components/common';
import { useAuth } from '../../store/auth';
import { number, time } from '../../utils/format';
import { group, place, useJobs } from './jobView';
import { AllowNotifications } from './NewJob';
import { Freshness, Gate, JobCard, Unsent } from './parts';
import { useField } from './store';
export function Today() {
  const name = useAuth((s) => s.user.name);
  const waiting = useField((s) => s.queue.length);
  const jobs = useJobs();
  const { current, returned, due, next, submitted, done } = group(jobs);
  const machine = (current || next)?.equipment;
  const today = new Date().toDateString();
  const finished = [...submitted, ...done].filter(
    (j) => j.completedAt && new Date(j.completedAt).toDateString() === today,
  );
  const others = due.filter((j) => j !== next || current);
  const unanswered = jobs.filter(
    (j) => j.status === 'Scheduled' && j.duty?.state === 'Assigned',
  );
  return (
    <>
      <h1>Hello, {name.split(' ')[0]}</h1>
      <Freshness />
      <AllowNotifications />
      <Gate>
        {unanswered.length > 0 && (
          <section>
            <h2>New duties to acknowledge</h2>
            {unanswered.map((j) => (
              <JobCard key={j._id} job={j} />
            ))}
          </section>
        )}
        {returned.length > 0 && (
          <section>
            <h2>Needs correction</h2>
            {returned.map((j) => (
              <JobCard key={j._id} job={j} />
            ))}
          </section>
        )}
        {current ? (
          <section className="op-now">
            <small>Working now</small>
            <h2>{current.service}</h2>
            <p>{[current.farmer?.name, place(current)].join(' · ')}</p>
            <p>
              Started {time(current.startedAt)} at{' '}
              {number(current.startReading)} h
            </p>
            <Unsent job={current} />
            <Link className="op-button" to={`/jobs/${current._id}`}>
              Continue this job
            </Link>
          </section>
        ) : next ? (
          <section className="op-now idle">
            <small>Next job</small>
            <h2>{next.service}</h2>
            <p>{[next.farmer?.name, place(next)].join(' · ')}</p>
            <p>
              {new Date(next.startAt).toLocaleDateString('en-IN', {
                weekday: 'long',
                day: 'numeric',
                month: 'short',
              })}
              , {time(next.startAt)}
            </p>
            <Link className="op-button" to={`/jobs/${next._id}`}>
              Open this job
            </Link>
          </section>
        ) : (
          <EmptyState
            icon={CircleCheck}
            title="No open jobs"
            description="New jobs appear here when the office assigns them to you."
          />
        )}
        {machine && (
          <div className="op-machine">
            <Tractor size={24} />
            <div>
              <strong>{machine.name}</strong>
              <small>
                {[machine.code, machine.registrationNumber]
                  .filter(Boolean)
                  .join(' · ')}{' '}
                · {number(machine.engineHours)} h
              </small>
            </div>
          </div>
        )}
        {waiting > 0 && (
          <Link className="op-machine" to="/sync">
            <CloudUpload size={24} />
            <div>
              <strong>Waiting to be sent: {waiting}</strong>
              <small>Stored only on this device until then</small>
            </div>
          </Link>
        )}
        {others.length > 0 && (
          <section>
            <h2>Today’s jobs</h2>
            {others.map((j) => (
              <JobCard key={j._id} job={j} />
            ))}
          </section>
        )}
        {finished.length > 0 && (
          <section>
            <h2>Completed today</h2>
            {finished.map((j) => (
              <JobCard key={j._id} job={j} />
            ))}
          </section>
        )}
      </Gate>
    </>
  );
}
