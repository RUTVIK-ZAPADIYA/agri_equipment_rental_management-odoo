import { Link, useLocation } from 'react-router-dom';
import { ChevronsLeft, ChevronsRight, Tractor, X } from 'lucide-react';
import { currentItem, navigationFor } from '../../navigation/nav';
import { portals } from '../../portals/config';
import { useAuth } from '../../store/auth';
import { usePreferences } from '../../store/preferences';
import { Tip } from '../ui/menu';
function Entry({ entry, active, rail, onNavigate }) {
  const Icon = entry.icon;
  return (
    <Tip label={rail && entry.label} side="right">
      <Link
        to={entry.to}
        onClick={onNavigate}
        className={`nav-link ${active ? 'active' : ''}`}
        aria-current={active ? 'page' : undefined}
        aria-label={rail ? entry.label : undefined}
      >
        <Icon size={17} />
        {!rail && <span>{entry.label}</span>}
      </Link>
    </Tip>
  );
}
export function Sidebar({ open, onClose, compact }) {
  const can = useAuth((s) => s.can);
  const user = useAuth((s) => s.user);
  const collapsed = usePreferences((s) => s.collapsed) || compact;
  const set = usePreferences((s) => s.set);
  const groups = navigationFor(user.role, can);
  const current = currentItem(useLocation(), groups);
  const rail = collapsed && !open;
  const toggle = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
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
      <nav aria-label="Main navigation">
        {groups.map((g) => (
          <div
            className="nav-group"
            key={g.id}
            role="group"
            aria-label={g.label}
          >
            {!rail && <p aria-hidden="true">{g.label}</p>}
            {g.items.map((entry) => (
              <Entry
                key={entry.to}
                entry={entry}
                rail={rail}
                active={current?.to === entry.to}
                onNavigate={onClose}
              />
            ))}
          </div>
        ))}
      </nav>
      {!open && !compact && (
        <div className="side-foot">
          <Tip label={toggle} side="right">
            <button
              type="button"
              className="side-toggle"
              aria-label={toggle}
              onClick={() => set({ collapsed: !collapsed })}
            >
              {collapsed ? (
                <ChevronsRight size={17} />
              ) : (
                <ChevronsLeft size={17} />
              )}
            </button>
          </Tip>
        </div>
      )}
    </aside>
  );
}
