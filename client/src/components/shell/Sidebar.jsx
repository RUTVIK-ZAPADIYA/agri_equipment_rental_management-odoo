import { Link, useLocation } from 'react-router-dom';
import {
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Tractor,
  X,
} from 'lucide-react';
import { currentItem, navigationFor } from '../../navigation/nav';
import { portals } from '../../portals/config';
import { initials } from '../../utils/format';
import { useAuth } from '../../store/auth';
import { usePreferences } from '../../store/preferences';
import { Menu, MenuContent, MenuTrigger, Tip } from '../ui/menu';
import * as M from '@radix-ui/react-dropdown-menu';
const initiallyOpen = [
  'workspace',
  'master',
  'operations',
  'overview',
  'rentals',
  'customers',
  'fleet',
];
function Entry({ entry, active, onNavigate }) {
  const Icon = entry.icon;
  return (
    <Link
      to={entry.to}
      onClick={onNavigate}
      className={`nav-link ${active ? 'active' : ''}`}
      aria-current={active ? 'page' : undefined}
    >
      <Icon size={17} />
      <span>{entry.label}</span>
    </Link>
  );
}
function Rail({ groups, current }) {
  return (
    <nav className="rail" aria-label="Main navigation">
      {groups.map((g) => (
        <Menu key={g.id}>
          <Tip label={g.label} side="right">
            <MenuTrigger asChild>
              <button
                type="button"
                className={current?.group.id === g.id ? 'active' : ''}
                aria-label={g.label}
              >
                <g.icon size={19} />
              </button>
            </MenuTrigger>
          </Tip>
          <MenuContent side="right" align="start" label={g.label}>
            {g.items.map((entry) => (
              <M.Item key={entry.to} asChild>
                <Link
                  to={entry.to}
                  className={`menu-item ${current?.to === entry.to ? 'current' : ''}`}
                >
                  <entry.icon size={16} />
                  <span>{entry.label}</span>
                </Link>
              </M.Item>
            ))}
          </MenuContent>
        </Menu>
      ))}
    </nav>
  );
}
export function Sidebar({ open, onClose, compact }) {
  const can = useAuth((s) => s.can);
  const user = useAuth((s) => s.user);
  const saved = usePreferences((s) => s.groups);
  const collapsed = usePreferences((s) => s.collapsed) || compact;
  const set = usePreferences((s) => s.set);
  const groups = navigationFor(user.role, can);
  const current = currentItem(useLocation(), groups);
  const rail = collapsed && !open;
  const isOpen = (id) =>
    saved[id] ?? (initiallyOpen.includes(id) || current?.group.id === id);
  return (
    <aside className={`sidebar ${open ? 'mobile-open' : ''}`} id="sidebar">
      <div className="side-head">
        <Link
          className="brand"
          to="/"
          onClick={onClose}
          aria-label="AgriDesk home"
        >
          <span className="brand-icon">
            <Tractor size={20} />
          </span>
          {!rail && (
            <span>
              AgriDesk<small>{portals[user.role].title}</small>
            </span>
          )}
        </Link>
        {open && (
          <button
            type="button"
            className="side-close"
            aria-label="Close navigation"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        )}
      </div>
      {rail ? (
        <Rail groups={groups} current={current} />
      ) : (
        <nav aria-label="Main navigation">
          {groups.map((g) => {
            const shown = isOpen(g.id);
            return (
              <div className="nav-group" key={g.id}>
                <button
                  type="button"
                  aria-expanded={shown}
                  aria-controls={'nav-' + g.id}
                  onClick={() => set({ groups: { ...saved, [g.id]: !shown } })}
                >
                  {g.label}
                  {!shown && current?.group.id === g.id && (
                    <i aria-label="Contains the current page" />
                  )}
                  <ChevronDown size={14} />
                </button>
                <div
                  id={'nav-' + g.id}
                  className="nav-items"
                  data-open={shown}
                  inert={!shown}
                >
                  <div>
                    {g.items.map((entry) => (
                      <Entry
                        key={entry.to}
                        entry={entry}
                        active={current?.to === entry.to}
                        onNavigate={onClose}
                      />
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </nav>
      )}
      <div className="side-foot">
        {!rail && (
          <Link
            to="/settings?section=account"
            onClick={onClose}
            className="side-user"
          >
            <span className="avatar">{initials(user.name)}</span>
            <span>
              <strong>{user.name}</strong>
              <small>{user.role}</small>
            </span>
          </Link>
        )}
        {!open && !compact && (
          <Tip
            label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            side="right"
          >
            <button
              type="button"
              className="side-toggle"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => set({ collapsed: !collapsed })}
            >
              {collapsed ? (
                <ChevronsRight size={17} />
              ) : (
                <ChevronsLeft size={17} />
              )}
            </button>
          </Tip>
        )}
      </div>
    </aside>
  );
}
