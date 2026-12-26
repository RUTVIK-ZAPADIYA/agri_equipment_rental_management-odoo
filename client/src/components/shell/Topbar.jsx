import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  LogOut,
  Menu as MenuIcon,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  UserRound,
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
import { AttentionList, NoticeList } from './Notices';
import { currentItem, navigationFor, quickActions } from '../../navigation/nav';
import { useApi } from '../../hooks/useApi';
import { useAttention } from '../../hooks/useAttention';
import { useLive, useLiveConnection } from '../../hooks/useLive';
import { useAuth } from '../../store/auth';
import { useToasts } from '../../store/toasts';
import { useFinancialYear, usePreferences } from '../../store/preferences';
import { currentYear, yearLabel } from '../../utils/period';
import { errorMessage } from '../../utils/format';
import { initials } from '../../utils/format';
import { useAppliedTheme } from '../../hooks/useTheme';

const watchConnection = (notify) => {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
};
export function Connection() {
  const online = useSyncExternalStore(watchConnection, () => navigator.onLine);
  return (
    <span className={`connection ${online ? '' : 'offline'}`} role="status">
      <i />
      {online ? 'Main workspace' : 'You are offline'}
    </span>
  );
}
function Breadcrumbs() {
  const location = useLocation();
  const can = useAuth((s) => s.can);
  const role = useAuth((s) => s.user.role);
  const current = currentItem(location, navigationFor(role, can));
  const nested = current && location.pathname !== current.to.split('?')[0];
  if (!current)
    return (
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <strong>AgriDesk</strong>
      </nav>
    );
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <span>{current.group.label}</span>
      <ChevronRight size={14} aria-hidden="true" />
      {nested ? (
        <>
          <Link to={current.to}>{current.label}</Link>
          <ChevronRight size={14} aria-hidden="true" />
          <strong aria-current="page">Details</strong>
        </>
      ) : (
        <strong aria-current="page">{current.label}</strong>
      )}
    </nav>
  );
}
function YearPicker() {
  const { year, yearStart } = useFinancialYear();
  const set = usePreferences((s) => s.set);
  const running = currentYear(yearStart);
  return (
    <Menu>
      <Tip label="Financial year for reports">
        <MenuTrigger asChild>
          <Button variant="ghost" className="year-picker">
            <CalendarRange size={16} />
            {yearLabel(year, yearStart)}
            <ChevronDown size={14} />
          </Button>
        </MenuTrigger>
      </Tip>
      <MenuContent label="Used by reports and analytics">
        {Array.from({ length: 5 }, (_, i) => running - i).map((y) => (
          <MenuItem
            key={y}
            tone={y === year ? 'current' : ''}
            onSelect={() => set({ year: y === running ? null : y })}
          >
            {yearLabel(y, yearStart)}
            {y === running && ' · current'}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}
export function Notifications() {
  const [open, setOpen] = useState(false);
  const muted = usePreferences((s) => s.mutedAlerts);
  const notices = useApi('/notifications');
  const attention = useAttention();
  const refresh = notices.reload;
  const refreshCounts = attention.reload;
  const toast = useToasts((s) => s.add);
  useLiveConnection();
  useLive((notice) => {
    refresh();
    refreshCounts();
    if (notice && !document.hidden) toast(notice.title);
  });
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) {
        refresh();
        refreshCounts();
      }
    }, 120000);
    return () => clearInterval(timer);
  }, [refresh, refreshCounts]);
  const unread = (notices.data || []).filter((n) => !n.readAt).length;
  const waiting = (attention.data || []).filter(
    (a) => a.count && !muted.includes(a.id),
  );
  const close = () => setOpen(false);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          refresh();
          refreshCounts();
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
            {unread > 0 ? (
              <b>{unread > 9 ? '9+' : unread}</b>
            ) : (
              waiting.length > 0 && <i />
            )}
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
        {waiting.length > 0 && (
          <AttentionList items={waiting} onNavigate={close} />
        )}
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
          !waiting.length && (
            <EmptyState
              title="You’re all caught up"
              description="Job, stock and payment updates will appear here."
            />
          )
        )}
      </PopoverContent>
    </Popover>
  );
}
export function QuickCreate({ label = 'Create' }) {
  const navigate = useNavigate();
  const can = useAuth((s) => s.can);
  const actions = quickActions.filter((a) => can(a.permission));
  if (!actions.length) return null;
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button className="quick-create">
          <Plus size={16} />
          <span>{label}</span>
        </Button>
      </MenuTrigger>
      <MenuContent label="Quick create">
        {actions.map((a) => (
          <MenuItem key={a.to} icon={a.icon} onSelect={() => navigate(a.to)}>
            {a.label}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}
export function ProfileMenu() {
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const toast = useToasts((s) => s.add);
  const set = usePreferences((s) => s.set);
  const [leaving, setLeaving] = useState(false);
  const dark = useAppliedTheme() === 'dark';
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
          <span className="avatar">{initials(user.name)}</span>
          <span className="profile-name">
            <strong>{user.name}</strong>
            <small>{user.role}</small>
          </span>
          <ChevronDown size={14} />
        </button>
      </MenuTrigger>
      <MenuContent label={user.email}>
        <MenuItem
          icon={UserRound}
          onSelect={() => navigate('/settings?section=account')}
        >
          Your account
        </MenuItem>
        <MenuItem icon={Settings} onSelect={() => navigate('/settings')}>
          Settings
        </MenuItem>
        <MenuItem
          icon={dark ? Sun : Moon}
          onSelect={() => set({ theme: dark ? 'light' : 'dark' })}
        >
          {dark ? 'Light theme' : 'Dark theme'}
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={LogOut} onSelect={signOut}>
          Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
export function Topbar({ onMenu, menuOpen, onSearch, onHelp }) {
  const can = useAuth((s) => s.can);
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
      <Breadcrumbs />
      <button type="button" className="search-trigger" onClick={onSearch}>
        <Search size={16} />
        <span>Search records</span>
        <kbd>Ctrl K</kbd>
      </button>
      <div className="topbar-right">
        <Connection />
        {can('accounts:write') && <YearPicker />}
        <QuickCreate />
        <Notifications />
        <Tip label="Help">
          <Button
            variant="ghost"
            size="icon"
            className="help-button"
            aria-label="Help and keyboard shortcuts"
            onClick={onHelp}
          >
            <CircleHelp size={18} />
          </Button>
        </Tip>
        <ProfileMenu />
      </div>
    </header>
  );
}
