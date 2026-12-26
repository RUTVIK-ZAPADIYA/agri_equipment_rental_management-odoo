import { useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Bell,
  CloudOff,
  CloudUpload,
  House,
  ListChecks,
  RefreshCw,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import { NewJobBanner } from '../portals/operator/NewJob';
import { useField } from '../portals/operator/store';
import { useApi } from '../hooks/useApi';
import { useLive } from '../hooks/useLive';
import { useWorkspaceTheme } from '../hooks/useTheme';
import { plural } from '../utils/format';
const tabs = [
  ['/dashboard', 'Today', House],
  ['/jobs', 'Jobs', ListChecks],
  ['/sync', 'Unsent', CloudUpload],
  ['/alerts', 'Alerts', Bell],
  ['/account', 'Account', UserRound],
];
/** One line that always tells the truth about where the work is stored. */
function Status() {
  const { state, syncing, queue, storageError, sendNow } = useField();
  const problems = queue.filter((e) => e.state === 'rejected').length;
  const waiting = queue.length - problems;
  const unsent = waiting
    ? `${plural(waiting, 'entry', 'entries')} not sent yet`
    : '';
  const [tone, Icon, text] = storageError
    ? ['bad', TriangleAlert, 'This phone cannot store entries']
    : problems
      ? [
          'bad',
          TriangleAlert,
          `${plural(problems, 'entry needs', 'entries need')} your attention`,
        ]
      : state === 'offline'
        ? ['warn', CloudOff, ['Offline', unsent].filter(Boolean).join(' · ')]
        : state === 'error'
          ? ['warn', CloudOff, 'The office system is not responding']
          : waiting
            ? ['warn', CloudUpload, syncing ? `Sending… ${unsent}` : unsent]
            : ['', RefreshCw, syncing ? 'Checking…' : 'Online · all sent'];
  return (
    <button
      type="button"
      className={`op-status ${tone}`}
      onClick={sendNow}
      aria-label={`${text}. Check again.`}
    >
      <Icon size={16} className={syncing ? 'spin' : ''} />
      <span role="status">{text}</span>
    </button>
  );
}
export function OperatorLayout() {
  useWorkspaceTheme();
  const { pathname } = useLocation();
  const waiting = useField((s) => s.queue.length);
  const alerts = useApi('/notifications');
  useLive(alerts.reload);
  const counts = {
    '/sync': waiting,
    '/alerts': alerts.data?.filter((n) => !n.readAt).length,
  };
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="op-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header>
        <strong>AgriDesk</strong>
        <Status />
      </header>
      <main id="main" tabIndex={-1}>
        <NewJobBanner notices={alerts.data} />
        <Outlet />
      </main>
      <nav aria-label="Main navigation">
        {tabs.map(([to, label, Icon]) => (
          <NavLink key={to} to={to}>
            <span>
              <Icon size={22} />
              {counts[to] > 0 && <b>{counts[to]}</b>}
            </span>
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
