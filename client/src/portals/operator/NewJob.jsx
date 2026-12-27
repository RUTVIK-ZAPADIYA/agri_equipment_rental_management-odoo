import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, BellRing } from 'lucide-react';
import { announce } from '../../hooks/useLive';
import { api } from '../../services/api';
import { useToasts } from '../../store/toasts';
import { errorMessage } from '../../utils/format';
import { useJobs } from './jobView';
import { allowNotifications, freshJobs, usePermission } from './jobAlerts';
const markRead = (id) =>
  api
    .patch(`/notifications/${id}/read`)
    .then(() => announce(null))
    // Still unread on the server, so it is offered again next time.
    .catch(() => {});
/** Stays on every screen until the operator opens the new job or puts it off. */
export function NewJobBanner({ notices }) {
  const { pathname } = useLocation();
  const [seen, setSeen] = useState([]);
  const fresh = freshJobs(notices, useJobs());
  const opened = fresh.find((n) => n.path === pathname)?._id;
  useEffect(() => {
    if (opened) markRead(opened);
  }, [opened]);
  const waiting = fresh.filter(
    (n) => n._id !== opened && !seen.includes(n._id),
  );
  const [notice] = waiting;
  return (
    <div role="alert">
      {notice && (
        <section className="op-new-job">
          <BellRing size={24} aria-hidden="true" />
          <div>
            <strong>New job for you</strong>
            <p>{notice.message}</p>
            {waiting.length > 1 && (
              <small>{waiting.length - 1} more after this one</small>
            )}
          </div>
          <div className="op-pair">
            <Link className="op-button" to={notice.path}>
              Open job
            </Link>
            <button
              type="button"
              className="op-button light"
              onClick={() => {
                setSeen((ids) => [...ids, notice._id]);
                markRead(notice._id);
              }}
            >
              Later
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
/** Browsers only ask for permission after a tap, so the operator is offered one. */
export function AllowNotifications({ explain = false }) {
  const { state, push, connecting } = usePermission();
  const toast = useToasts((s) => s.add);
  if (state === 'default')
    return (
      <button
        type="button"
        className="op-button light"
        onClick={() =>
          allowNotifications().catch((error) =>
            toast(errorMessage(error), 'error'),
          )
        }
      >
        <Bell size={20} />
        Turn on new job notifications
      </button>
    );
  if (!explain || !state) return null;
  return (
    <p className="op-hint">
      {state === 'granted'
        ? push
          ? 'New job notifications are on for this device, even when the portal is closed.'
          : connecting
            ? 'Connecting this device to new job notifications… Keep the portal open for a moment.'
            : 'New job notifications are on for this device while the portal is open.'
        : 'New job notifications are blocked. Allow them for this site in the browser settings.'}
    </p>
  );
}
