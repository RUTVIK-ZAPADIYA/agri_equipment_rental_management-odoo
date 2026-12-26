import { useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EmptyState } from '../../components/common';
import { datetime, number, plural } from '../../utils/format';
import { entryNames, useJobs } from './jobView';
import { dependants } from './outbox';
import { WorkForm } from './WorkForm';
import { useField } from './store';
const labels = {
  startReading: ['Start', 'h'],
  endReading: ['End', 'h'],
  engineHours: ['Meter', 'h'],
  areaAcres: ['Area', 'acres'],
  fuelLitres: ['Diesel', 'L'],
};
const contents = (data) =>
  Object.entries(data || {})
    .map(([key, value]) =>
      labels[key]
        ? `${labels[key][0]} ${number(value)} ${labels[key][1]}`
        : typeof value === 'string'
          ? value
          : '',
    )
    .filter(Boolean)
    .join(' · ');
export function Outbox() {
  const { queue, retry, discard, sendNow, syncing, state } = useField();
  const jobs = useJobs();
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const jobOf = (entry) => jobs.find((j) => j._id === entry.job);
  const extra = removing ? dependants(removing, queue).length : 0;
  return (
    <>
      <h1>Unsent entries</h1>
      {!queue.length ? (
        <EmptyState
          icon={CircleCheck}
          title="Everything has been sent"
          description="Entries wait here when there is no connection."
        />
      ) : (
        <>
          <p>
            These are stored only on this device. The office cannot see them
            yet.
          </p>
          <button
            type="button"
            className="op-button"
            disabled={syncing}
            onClick={sendNow}
          >
            {syncing ? 'Sending…' : 'Send now'}
          </button>
          {state === 'offline' && (
            <p className="op-hint">
              No connection. Sending continues by itself once there is one.
            </p>
          )}
          <ul className="op-queue">
            {queue.map((entry) => {
              const job = jobOf(entry);
              const rejected = entry.state === 'rejected';
              const moved = job && entry.revision !== job.revision;
              return (
                <li key={entry.seq} className={rejected ? 'bad' : ''}>
                  <strong>{entryNames[entry.command]}</strong>
                  <small>
                    {entry.title} · {datetime(entry.occurredAt)}
                  </small>
                  {entry.data && <p>{contents(entry.data)}</p>}
                  {rejected ? (
                    <p className="op-error">Not accepted: {entry.error}</p>
                  ) : (
                    <p className="op-unsent">
                      {entry.error
                        ? `Will be tried again: ${entry.error}`
                        : 'Waiting to be sent'}
                    </p>
                  )}
                  {rejected && (
                    <div className="op-pair">
                      {job && entry.data ? (
                        <button
                          type="button"
                          className="op-button light"
                          onClick={() => setEditing({ entry, job })}
                        >
                          Check and send again
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="op-button light"
                          onClick={() => retry(entry.seq)}
                        >
                          Send again
                        </button>
                      )}
                      <button
                        type="button"
                        className="op-button danger"
                        onClick={() => setRemoving(entry)}
                      >
                        Discard
                      </button>
                    </div>
                  )}
                  {rejected && moved && (
                    <p className="op-hint">
                      The office changed this job in the meantime. Look at the
                      job before sending again.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {editing && (
        <WorkForm
          command={editing.entry.command}
          job={editing.job}
          entry={editing.entry}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <ConfirmDialog
          title="Discard this entry?"
          description={`It was never received by the office and cannot be restored.${
            extra
              ? ` ${plural(extra, 'later entry', 'later entries')} of the same job will be discarded with it.`
              : ''
          }`}
          destructive
          confirm="Discard entry"
          onConfirm={() => discard(removing.seq)}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  );
}
