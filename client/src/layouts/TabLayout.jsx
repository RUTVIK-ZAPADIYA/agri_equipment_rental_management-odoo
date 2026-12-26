import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Search, Tractor } from 'lucide-react';
import {
  Connection,
  Notifications,
  ProfileMenu,
  QuickCreate,
} from '../components/shell/Topbar';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  TooltipProvider,
} from '../components/ui/menu';
import { Loading } from '../components/common';
import { currentItem, navigationFor } from '../navigation/nav';
import { portals } from '../portals/config';
import { useAuth } from '../store/auth';
import { useWorkspaceTheme } from '../hooks/useTheme';
const CommandPalette = lazy(() =>
  import('../components/shell/CommandPalette').then((m) => ({
    default: m.CommandPalette,
  })),
);
/** One row of tabs instead of a sidebar, for people who work through a few queues all day. */
export function TabLayout({ searchable, createLabel, className = '' }) {
  useWorkspaceTheme();
  const user = useAuth((s) => s.user);
  const can = useAuth((s) => s.can);
  const navigate = useNavigate();
  const location = useLocation();
  const [searching, setSearching] = useState(false);
  const tabs = useRef(null);
  const groups = navigationFor(user.role, can);
  const current = currentItem(location, groups);
  const [main, more] = [
    groups.find((g) => g.id !== 'more')?.items || [],
    groups.find((g) => g.id === 'more')?.items || [],
  ];
  useEffect(() => {
    window.scrollTo(0, 0);
    tabs.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [location.pathname, location.search]);
  useEffect(() => {
    if (!searchable) return;
    const keys = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [searchable]);
  return (
    <TooltipProvider delayDuration={300}>
      <div className={`tab-shell ${className}`}>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <header className="tab-head">
          <div>
            <Link className="tab-brand" to="/" aria-label="AgriDesk home">
              <Tractor size={20} />
              <span>
                AgriDesk<small>{portals[user.role].title}</small>
              </span>
            </Link>
            {searchable && (
              <button
                type="button"
                className="search-trigger"
                onClick={() => setSearching(true)}
              >
                <Search size={16} />
                <span>Find a farmer, booking or invoice</span>
                <kbd>Ctrl K</kbd>
              </button>
            )}
            <div className="topbar-right">
              <Connection />
              {createLabel && <QuickCreate label={createLabel} />}
              <Notifications />
              <ProfileMenu />
            </div>
          </div>
          <nav aria-label="Main navigation" ref={tabs}>
            {main.map((entry) => (
              <Link
                key={entry.to}
                to={entry.to}
                aria-current={current?.to === entry.to ? 'page' : undefined}
              >
                <entry.icon size={17} />
                {entry.label}
              </Link>
            ))}
            {more.length > 0 && (
              <Menu>
                <MenuTrigger asChild>
                  <button type="button">
                    More
                    <ChevronDown size={14} />
                  </button>
                </MenuTrigger>
                <MenuContent label="Additional access">
                  {more.map((entry) => (
                    <MenuItem
                      key={entry.to}
                      icon={entry.icon}
                      onSelect={() => navigate(entry.to)}
                    >
                      {entry.label}
                    </MenuItem>
                  ))}
                </MenuContent>
              </Menu>
            )}
          </nav>
        </header>
        <main className="page-content" id="main" tabIndex={-1}>
          <Suspense fallback={<Loading rows={6} />}>
            <Outlet />
          </Suspense>
        </main>
        <Suspense fallback={null}>
          {searching && <CommandPalette onClose={() => setSearching(false)} />}
        </Suspense>
      </div>
    </TooltipProvider>
  );
}
