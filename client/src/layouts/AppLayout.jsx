import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from '../components/shell/Sidebar';
import { Topbar } from '../components/shell/Topbar';
import { TooltipProvider } from '../components/ui/menu';
import { ExitGhost } from '../components/ui/ExitGhost';
import { Loading } from '../components/common';
import { usePreferences } from '../store/preferences';
import { useAppliedTheme, useMedia } from '../hooks/useTheme';
const CommandPalette = lazy(() =>
  import('../components/shell/CommandPalette').then((m) => ({
    default: m.CommandPalette,
  })),
);
const Help = lazy(() =>
  import('../components/shell/Help').then((m) => ({ default: m.Help })),
);
// The theme belongs to the workspace; the public website keeps its own colours.
function useTheme() {
  const applied = useAppliedTheme();
  const density = usePreferences((s) => s.density);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = applied;
    root.dataset.density = density;
    return () => {
      delete root.dataset.theme;
      delete root.dataset.density;
    };
  }, [applied, density]);
}
const typing = (target) =>
  target.closest?.('input, textarea, select, [contenteditable]');
export function AppLayout() {
  useTheme();
  const [menu, setMenu] = useState(false);
  const [panel, setPanel] = useState(null);
  const narrow = useMedia('(max-width: 900px)');
  const compact = useMedia('(max-width: 1180px)');
  const collapsed = usePreferences((s) => s.collapsed);
  const { pathname, search } = useLocation();
  const main = useRef(null);
  useLayoutEffect(() => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      main.current.animate?.([{ opacity: 0 }, { opacity: 1 }], {
        duration: 220,
        easing: 'ease-out',
      });
  }, [pathname]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname, search]);
  useEffect(() => {
    function keys(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPanel('search');
      }
      if (event.key === 'Escape') setMenu(false);
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        typing(event.target)
      )
        return;
      if (document.querySelector('[role="dialog"]')) return;
      if (event.key === '/') {
        event.preventDefault();
        setPanel('search');
      }
      if (event.key === '?') setPanel('help');
      if (event.key === '[')
        usePreferences.setState((s) => ({ collapsed: !s.collapsed }));
    }
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, []);
  return (
    <TooltipProvider delayDuration={300}>
      <div className={`app-shell ${collapsed || compact ? 'collapsed' : ''}`}>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {menu && narrow && (
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="sidebar-overlay"
            onClick={() => setMenu(false)}
          >
            <ExitGhost />
          </button>
        )}
        <Sidebar
          open={menu && narrow}
          compact={compact}
          onClose={() => setMenu(false)}
        />
        <div className="main-shell">
          <Topbar
            onMenu={() => setMenu(true)}
            menuOpen={menu}
            onSearch={() => setPanel('search')}
            onHelp={() => setPanel('help')}
          />
          <main className="page-content" id="main" tabIndex={-1} ref={main}>
            <Suspense fallback={<Loading rows={6} />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
        <Suspense fallback={null}>
          {panel === 'search' && (
            <CommandPalette onClose={() => setPanel(null)} />
          )}
          {panel === 'help' && <Help onClose={() => setPanel(null)} />}
        </Suspense>
      </div>
    </TooltipProvider>
  );
}
