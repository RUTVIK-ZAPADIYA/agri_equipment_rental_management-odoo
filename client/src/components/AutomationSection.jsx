import { useApi } from '../hooks/useApi';
import { queueStates } from '../modules/automation';
import { datetime } from '../utils/format';
import { Badge, Details, ErrorState, Loading, Timeline } from './common';
const mail = {
  Queued: 'waiting to be sent',
  Sending: 'being sent',
  Sent: 'sent',
  Failed: 'could not be delivered',
  Expired: 'not sent in time',
};
/** What automation did with one booking, and who was told about it. */
export function AutomationSection({ booking }) {
  const { data, error, reload } = useApi('/automation/bookings/' + booking);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading rows={3} />;
  const { queue, runs, duties, deliveries, position } = data;
  if (!queue?.state && !runs.length && !duties.length && !deliveries.length)
    return null;
  return (
    <>
      <h3 className="sub-title">Automation</h3>
      <Details
        items={[
          queue?.state && ['Status', queueStates[queue.state]],
          position && ['Place in the queue', position],
          ['Request received', datetime(data.requestedAt)],
          queue?.reason && ['Reason', queue.reason, true],
          queue?.suggestedStart && [
            'Next free time',
            datetime(queue.suggestedStart),
          ],
        ].filter(Boolean)}
      />
      {duties.length > 0 && (
        <ul className="auto-list">
          {duties.map((d) => (
            <li key={d._id}>
              <span>
                <strong>{d.employee?.name}</strong>
                <small>
                  {[
                    d.number,
                    d.acknowledgedAt &&
                      `Acknowledged ${datetime(d.acknowledgedAt)}`,
                    d.reason,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              <Badge>{d.duty}</Badge>
            </li>
          ))}
        </ul>
      )}
      {runs.length > 0 && (
        <Timeline
          items={runs.map((r) => ({
            id: r._id,
            title: r.decision,
            time: datetime(r.createdAt),
            state: ['Failed', 'Escalated'].includes(r.status)
              ? 'stopped'
              : 'done',
            note: [r.reason, r.actor?.name].filter(Boolean).join(' · '),
          }))}
        />
      )}
      {deliveries.length > 0 && (
        <>
          <h3 className="sub-title">Emails</h3>
          <ul className="auto-list">
            {deliveries.map((d) => (
              <li key={d._id}>
                <span>
                  <strong>{d.label}</strong>
                  <small>
                    {d.recipient.name} · {mail[d.status]}
                    {d.sentAt && ' ' + datetime(d.sentAt)}
                  </small>
                </span>
                <Badge>{d.status}</Badge>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
