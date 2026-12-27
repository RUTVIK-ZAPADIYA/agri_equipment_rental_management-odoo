import { lazy, useEffect } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../store/auth';
import { EmptyState } from '../components/common';
import { Button } from '../components/ui/button';
import { areas } from '../modules/operations';
import { modules } from '../modules/config';
// Each page is its own download, so opening one module never loads the rest.
const downloads = [];
const page = (load, name) => {
  downloads.push(load);
  return lazy(() => load().then((m) => ({ default: m[name] })));
};
/** Fetches the other pages while nothing else is going on, so they open at once. */
function usePageDownloads() {
  useEffect(() => {
    if (navigator.connection?.saveData) return;
    const later = window.requestIdleCallback || ((work) => setTimeout(work, 1));
    const timer = setTimeout(
      () => downloads.forEach((load) => later(() => load().catch(() => {}))),
      2500,
    );
    return () => clearTimeout(timer);
  }, []);
}
const EngineHours = page(() => import('../pages/EngineHours'), 'EngineHours');
const ResourcePage = page(
  () => import('../pages/ResourcePage'),
  'ResourcePage',
);
const DetailPage = page(() => import('../pages/DetailPage'), 'DetailPage');
const Bookings = page(() => import('../pages/Bookings'), 'Bookings');
const Operations = page(() => import('../pages/Operations'), 'Operations');
const Reports = page(() => import('../pages/Reports'), 'Reports');
const Notifications = page(
  () => import('../pages/Notifications'),
  'Notifications',
);
const Enroll = page(() => import('../pages/Enroll'), 'Enroll');
const Settings = page(() => import('../pages/Settings'), 'Settings');
const Automation = page(() => import('../pages/Automation'), 'Automation');
const AutomationSettings = page(
  () => import('../pages/AutomationSettings'),
  'AutomationSettings',
);

function Guard({ permission, children }) {
  const allowed = useAuth((s) => s.can(permission));
  return allowed ? (
    children
  ) : (
    <EmptyState
      title="Access restricted"
      description="Your account does not have permission to open this section."
    />
  );
}
// Fields belong to their farmer and are edited there.
const pages = Object.keys(modules).filter((r) => r !== 'fields');
const guarded = (permission, element) => (
  <Guard permission={permission}>{element}</Guard>
);

/**
 * The pages every desktop portal shares. A portal supplies its own layout and
 * dashboard; permissions decide which of the shared pages open.
 */
export function WorkspaceRoutes({ layout: Layout, dashboard: Home, home }) {
  usePageDownloads();
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path={home} element={<Home />} />
        <Route
          path={home === '/' ? '/dashboard' : '/'}
          element={<Navigate to={home} replace />}
        />
        <Route path="/login" element={<Navigate to={home} replace />} />
        {/* Pages that were merged into others keep their old addresses. */}
        {[
          ['/operations', home],
          ['/analytics', '/reports'],
          ['/roles', '/users'],
          ['/jobs/*', '/bookings'],
          ['/fields/*', '/farmers'],
        ].map(([from, to]) => (
          <Route
            key={from}
            path={from}
            element={<Navigate to={to} replace />}
          />
        ))}
        <Route
          path="/bookings"
          element={guarded('bookings:read', <Bookings />)}
        />
        <Route path="/reports" element={guarded('reports:read', <Reports />)} />
        <Route
          path="/engine-hours"
          element={guarded('maintenance:work', <EngineHours />)}
        />
        <Route path="/enroll" element={guarded('users:write', <Enroll />)} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/settings" element={<Settings />} />
        <Route
          path="/automation"
          element={guarded('bookings:read', <Automation />)}
        />
        <Route
          path="/automation/settings"
          element={guarded('automation:manage', <AutomationSettings />)}
        />
        {Object.entries(areas).map(([key, area]) => (
          <Route
            key={key}
            path={'/' + key}
            element={guarded(
              area.permission,
              <Operations key={key} area={key} />,
            )}
          />
        ))}
        {pages.map((resource) => (
          <Route
            key={resource}
            path={`/${resource}`}
            element={guarded(
              `${resource}:read`,
              <ResourcePage key={resource} resource={resource} />,
            )}
          />
        ))}
        {pages
          .filter((r) => r !== 'users')
          .map((resource) => (
            <Route
              key={`${resource}-detail`}
              path={`/${resource}/:id`}
              element={guarded(
                `${resource}:read`,
                <DetailPage key={resource} resource={resource} />,
              )}
            />
          ))}
        <Route
          path="*"
          element={
            <EmptyState
              title="Page not found"
              description="This page is not part of your workspace."
              action={
                <Button asChild>
                  <Link to={home}>Return to workspace</Link>
                </Button>
              }
            />
          }
        />
      </Route>
    </Routes>
  );
}
