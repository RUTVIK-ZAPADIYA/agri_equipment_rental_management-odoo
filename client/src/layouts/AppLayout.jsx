import { useState } from 'react';
import { NavLink, Link, Outlet, useLocation } from 'react-router-dom';
import {
  Tractor,
  LayoutDashboard,
  Users,
  MapPin,
  Sprout,
  Wrench,
  Tags,
  Shield,
  CalendarDays,
  Bell,
  LogOut,
  Menu,
  X,
  ChevronRight,
  ChevronsLeft,
  ArrowUpRight,
  Check,
} from 'lucide-react';
import { useAuth } from '../store/auth';
import { useToasts } from '../store/toasts';
import { useApi } from '../hooks/useApi';
import { api } from '../services/api';
import { errorMessage, datetime } from '../utils/format';
import { Button } from '../components/ui/button';
import { EmptyState, ErrorState, Loading } from '../components/common';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '../components/ui/dialog';
const links = [
  ['/', 'Overview', LayoutDashboard, 'dashboard:read'],
  ['/farmers', 'Farmers', Users, 'farmers:read'],
  ['/villages', 'Villages', MapPin, 'villages:read'],
  ['/fields', 'Fields', Sprout, 'fields:read'],
  ['/equipment', 'Equipment', Tractor, 'equipment:read'],
  ['/rental-services', 'Rental services', Tags, 'rental-services:read'],
  ['/bookings', 'Bookings', CalendarDays, 'farmers:read'],
  ['/users', 'Team members', Shield, 'users:read'],
];
function Notifications({ onClose }) {
  const { data, error, loading, reload } = useApi('/notifications');
  const toast = useToasts((s) => s.add);
  async function mark(id) {
    try {
      await api.patch(`/notifications/${id}/read`);
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogTitle className="dialog-title">Notifications</DialogTitle>
        <DialogDescription className="dialog-description">
          Updates for your account.
        </DialogDescription>
        {loading && !data ? (
          <Loading rows={3} />
        ) : error ? (
          <ErrorState message={error} retry={reload} />
        ) : data?.length ? (
          <div className="notification-list">
            {data.map((n) => (
              <div key={n._id} className={n.readAt ? 'read' : ''}>
                <h3>{n.title}</h3>
                <p>{n.message}</p>
                <small>{datetime(n.createdAt)}</small>
                {!n.readAt && (
                  <Button variant="ghost" size="sm" onClick={() => mark(n._id)}>
                    <Check size={14} />
                    Mark read
                  </Button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title="You’re all caught up"
            description="Your notifications will appear here."
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
export function AppLayout() {
  const user = useAuth((s) => s.user);
  const can = useAuth((s) => s.can);
  const logout = useAuth((s) => s.logout);
  const toast = useToasts((s) => s.add);
  const [mobile, setMobile] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const location = useLocation();
  const current =
    links.find(
      ([path]) => path !== '/' && location.pathname.startsWith(path),
    ) || links[0];
  async function signOut() {
    setLoggingOut(true);
    try {
      await logout();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setLoggingOut(false);
    }
  }
  return (
    <div className={`app-shell ${collapsed ? 'collapsed' : ''}`}>
      {mobile && (
        <button
          aria-label="Close navigation overlay"
          className="sidebar-overlay"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={`sidebar ${mobile ? 'mobile-open' : ''}`}>
        <Link className="brand" to="/" onClick={() => setMobile(false)}>
          <span className="brand-icon">
            <Tractor size={24} />
          </span>
          <div>
            AgriDesk<small>RENTAL MANAGEMENT</small>
          </div>
        </Link>
        <button
          className="mobile-close"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        >
          <X size={21} />
        </button>
        <div className="sidebar-label">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {links
            .filter(([, , , permission]) => can(permission))
            .map(([path, label, Icon]) => (
              <NavLink
                end={path === '/'}
                key={path}
                to={path}
                onClick={() => setMobile(false)}
                title={collapsed ? label : undefined}
                className={({ isActive }) =>
                  `nav-link ${isActive ? 'active' : ''}`
                }
              >
                <Icon size={19} />
                <span>{label}</span>
                {path === '/' && <span className="nav-active-dot" />}
              </NavLink>
            ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <span>
              <Sprout size={20} />
            </span>
            <h3>Ready for the season</h3>
            <p>
              Better records.
              <br />
              Smoother operations.
            </p>
            <Link to="/equipment">
              Explore your fleet <ArrowUpRight size={14} />
            </Link>
          </div>
          <div className="sidebar-foot">
            <span className="workspace-indicator" />
            <span>Internal workspace</span>
            <button
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed((c) => !c)}
            >
              <ChevronsLeft size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="mobile-menu"
              aria-label="Open navigation"
              onClick={() => setMobile(true)}
            >
              <Menu size={22} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{current[1]}</strong>
            {location.pathname.split('/').filter(Boolean).length > 1 && (
              <>
                <ChevronRight size={14} />
                <strong>Profile</strong>
              </>
            )}
          </div>
          <div className="topbar-right">
            <span className="workspace-status">
              <span />
              Live workspace
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open notifications"
              onClick={() => setNotifications(true)}
            >
              <Bell size={19} />
            </Button>
            <div className="user-summary">
              <span className="avatar">
                {user.name
                  .split(' ')
                  .map((n) => n[0])
                  .slice(0, 2)
                  .join('')}
              </span>
              <div>
                <strong>{user.name}</strong>
                <small>{user.role}</small>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Sign out"
              disabled={loggingOut}
              onClick={signOut}
            >
              <LogOut size={18} />
            </Button>
          </div>
        </header>
        <main className="page-content">
          <Outlet />
        </main>
        <footer className="app-footer">
          <span>AgriDesk · Equipment Rental Management</span>
          <span>Built around your business</span>
        </footer>
      </div>
      {notifications && (
        <Notifications onClose={() => setNotifications(false)} />
      )}
    </div>
  );
}
