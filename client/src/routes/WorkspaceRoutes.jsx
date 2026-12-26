import { lazy } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../store/auth';
import { EmptyState } from '../components/common';
import { Button } from '../components/ui/button';
import { areas } from '../modules/operations';
import { modules } from '../modules/config';
// Each page is its own download, so opening one module never loads the rest.
const page = (load, name) =>
  lazy(() => load().then((m) => ({ default: m[name] })));
const EngineHours = page(() => import('../pages/EngineHours'), 'EngineHours');
const OperationsDashboard = page(
  () => import('../pages/OperationsDashboard'),
  'OperationsDashboard',
);
const ResourcePage = page(
  () => import('../pages/ResourcePage'),
  'ResourcePage',
);
const DetailPage = page(() => import('../pages/DetailPage'), 'DetailPage');
const Bookings = page(() => import('../pages/Bookings'), 'Bookings');
const Operations = page(() => import('../pages/Operations'), 'Operations');
const Reports = page(() => import('../pages/Reports'), 'Reports');
const Analytics = page(() => import('../pages/Analytics'), 'Analytics');
const Roles = page(() => import('../pages/Roles'), 'Roles');
const Notifications = page(
  () => import('../pages/Notifications'),
  'Notifications',
);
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
const guarded = (permission, element) => (
  <Guard permission={permission}>{element}</Guard>
);

/**
 * The pages every desktop portal shares. A portal supplies its own layout and
 * dashboard; permissions decide which of the shared pages open.
 */
export function WorkspaceRoutes({ layout: Layout, dashboard: Home, home }) {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path={home} element={<Home />} />
        <Route
          path={home === '/' ? '/dashboard' : '/'}
          element={<Navigate to={home} replace />}
        />
        <Route path="/login" element={<Navigate to={home} replace />} />
        <Route path="/operations" element={<OperationsDashboard />} />
        <Route
          path="/bookings"
          element={guarded('bookings:read', <Bookings />)}
        />
        <Route path="/reports" element={guarded('reports:read', <Reports />)} />
        <Route
          path="/analytics"
          element={guarded('accounts:write', <Analytics />)}
        />
        <Route
          path="/engine-hours"
          element={guarded('maintenance:work', <EngineHours />)}
        />
        <Route path="/roles" element={guarded('users:read', <Roles />)} />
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
        {Object.keys(modules).map((resource) => (
          <Route
            key={resource}
            path={`/${resource}`}
            element={guarded(
              `${resource}:read`,
              <ResourcePage key={resource} resource={resource} />,
            )}
          />
        ))}
        {Object.keys(modules)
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
