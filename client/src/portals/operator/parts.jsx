import { Link } from 'react-router-dom';
import { ChevronRight, CloudOff } from 'lucide-react';
import { Badge, EmptyState, Loading } from '../../components/common';
import { ago } from '../../utils/format';
import { place, stateOf, when } from './jobView';
import { useField } from './store';
export function Unsent({ job }) {
  if (job.problem)
    return <span className="op-unsent bad">Needs your attention</span>;
  return job.unsent ? (
    <span className="op-unsent">
      <CloudOff size={14} />
      Saved on this device · not sent yet
    </span>
  ) : null;
}
export function JobCard({ job }) {
  return (
    <Link className="op-card" to={`/jobs/${job._id}`}>
      <div>
        <header>
          <strong>{job.service || 'Field work'}</strong>
          <Badge>{stateOf(job)}</Badge>
        </header>
        <p>{[job.farmer?.name, place(job)].filter(Boolean).join(' · ')}</p>
        <small>
          {when(job)} · {job.number}
        </small>
        <Unsent job={job} />
      </div>
      <ChevronRight size={20} aria-hidden="true" />
    </Link>
  );
}
/** Shown until this phone has received the jobs at least once. */
export function Gate({ children }) {
  const { loaded, work, state, error, sync, syncing } = useField();
  if (work)
    return work.employee ? (
      children
    ) : (
      <EmptyState
        title="Your account is not linked yet"
        description="Ask the office to link your account to your operator record. Your jobs then appear here."
      />
    );
  if (!loaded || (syncing && state === 'online')) return <Loading rows={6} />;
  return (
    <EmptyState
      icon={CloudOff}
      title="Your jobs are not on this device yet"
      description={
        error || 'Connect once to download them. After that they open offline.'
      }
      action={
        <button type="button" className="op-button" onClick={sync}>
          Try again
        </button>
      }
    />
  );
}
export function Freshness() {
  const at = useField((s) => s.work?.syncedAt);
  return at ? <p className="op-fresh">Jobs received {ago(at)}</p> : null;
}
