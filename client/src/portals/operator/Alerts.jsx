import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CloudOff } from 'lucide-react';
import { EmptyState, Loading } from '../../components/common';
import { useApi } from '../../hooks/useApi';
import { announce, useLive } from '../../hooks/useLive';
import { api } from '../../services/api';
import { ago } from '../../utils/format';
import { useField } from './store';
export function Alerts() {
  const state = useField((s) => s.state);
  const { data, error, reload } = useApi('/notifications');
  useEffect(() => {
    if (state === 'online') reload();
  }, [state, reload]);
  useLive(reload);
  const unread = data?.some((n) => !n.readAt);
  return (
    <>
      <h1>Alerts</h1>
      {unread && (
        <button
          type="button"
          className="op-button light"
          onClick={() =>
            api
              .post('/notifications/read-all')
              .then(() => announce(null))
              .catch(() => {})
          }
        >
          Mark all as read
        </button>
      )}
      {!data ? (
        error ? (
          <EmptyState
            icon={CloudOff}
            title="Alerts need a connection"
            description="Instructions for your jobs are also shown on each job."
          />
        ) : (
          <Loading rows={5} />
        )
      ) : data.length ? (
        <ul className="op-queue">
          {data.map((n) => (
            <li key={n._id} className={n.readAt ? 'read' : ''}>
              <strong>
                {n.path?.startsWith('/jobs/') ? (
                  <Link to={n.path}>{n.title}</Link>
                ) : (
                  n.title
                )}
              </strong>
              <p>{n.message}</p>
              <small>{ago(n.createdAt)}</small>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={Bell}
          title="No alerts"
          description="New jobs, changes and instructions appear here."
        />
      )}
    </>
  );
}
