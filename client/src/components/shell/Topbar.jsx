import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  CircleHelp,
  LogOut,
  Menu as MenuIcon,
  Search,
  Settings,
} from 'lucide-react';
import { Button } from '../ui/button';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tip,
} from '../ui/menu';
import { EmptyState, ErrorState, Loading } from '../common';
import { NoticeList } from './Notices';
import { currentItem, navigationFor } from '../../navigation/nav';
import { useApi } from '../../hooks/useApi';
import { useLive, useLiveConnection } from '../../hooks/useLive';
import { useAuth } from '../../store/auth';
import { useToasts } from '../../store/toasts';
import { errorMessage } from '../../utils/format';
import { Avatar } from '../Avatar';

const watchConnection = (notify) => {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
};
/** Says something only when the connection is lost. */
export function Connection() {
  const online = useSyncExternalStore(watchConnection, () => navigator.onLine);
  return (
    <span className="connection" role="status">
      {!online && (
        <>
          <i />
          You are offline
        </>
      )}
    </span>
  );
}
/** The way back from a record to its list. Every other page is named by its heading. */
function BackLink() {
  const location = useLocation();
  const can = useAuth((s) => s.can);
  const role = useAuth((s) => s.user.role);
  const page = currentItem(location, navigationFor(role, can))?.page;
  if (!page || location.pathname === page.to.split('?')[0]) return null;
  return (
    <Link className="back-link" to={page.to}>
      <ChevronLeft size={16} />
      {page.label}
    </Link>
  );
}
export function Notifications() {
  const [open, setOpen] = useState(false);
  const notices = useApi('/notifications');
  const refresh = notices.reload;
  const toast = useToasts((s) => s.add);
  useLiveConnection();
  useLive((notice) => {
    refresh();
    if (notice && !document.hidden) toast(notice.title);
  });
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) {
        refresh();
      }
    }, 120000);
    return () => clearInterval(timer);
  }, [refresh]);
  const unread = (notices.data || []).filter((n) => !n.readAt).length;
  const close = () => setOpen(false);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          refresh();
        }
      }}
    >
      <Tip label="Notifications">
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="bell"
            aria-label={`Notifications, ${unread} unread`}
          >
            <Bell size={18} />
            {unread > 0 && <b>{unread > 9 ? '9+' : unread}</b>}
          </Button>
        </PopoverTrigger>
      </Tip>
      <PopoverContent className="notice-pop">
        <header>
          <h3 className="popover-title">Notifications</h3>
          <Link to="/notifications" onClick={close}>
            View all
          </Link>
        </header>
        {notices.error ? (
          <ErrorState message={notices.error} retry={refresh} />
        ) : !notices.data ? (
          <Loading rows={3} />
        ) : notices.data.length ? (
          <NoticeList
            notices={notices.data.slice(0, 6)}
            reload={refresh}
            onNavigate={close}
          />
        ) : (
          <EmptyState
            title="You’re all caught up"
            description="Job, stock and payment updates will appear here."
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
export function ProfileMenu({ onHelp }) {
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const toast = useToasts((s) => s.add);
  const [leaving, setLeaving] = useState(false);
  async function signOut() {
    setLeaving(true);
    try {
      await logout();
    } catch (err) {
      toast(errorMessage(err), 'error');
      setLeaving(false);
    }
  }
  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          className="profile"
          aria-label={`Account menu for ${user.name}`}
          disabled={leaving}
        >
          <Avatar user={user} />
          <span className="profile-name">
            <strong>{user.name}</strong>
            <small>{user.role}</small>
          </span>
          <ChevronDown size={14} />
        </button>
      </MenuTrigger>
      <MenuContent label={user.email}>
        <MenuItem icon={Settings} onSelect={() => navigate('/settings')}>
          Settings
        </MenuItem>
        {onHelp && (
          <MenuItem icon={CircleHelp} onSelect={onHelp}>
            Help
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuItem icon={LogOut} onSelect={signOut}>
          Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
export function Topbar({ onMenu, menuOpen, onSearch, onHelp }) {
  return (
    <header className="topbar">
      <button
        type="button"
        className="icon-btn menu-toggle"
        aria-label="Open navigation"
        aria-expanded={menuOpen}
        aria-controls="sidebar"
        onClick={onMenu}
      >
        <MenuIcon size={20} />
      </button>
      <BackLink />
      <button type="button" className="search-trigger" onClick={onSearch}>
        <Search size={16} />
        <span>Search records</span>
        <kbd>Ctrl K</kbd>
      </button>
      <div className="topbar-right">
        <Connection />
        <Notifications />
        <ProfileMenu onHelp={onHelp} />
      </div>
    </header>
  );
}
