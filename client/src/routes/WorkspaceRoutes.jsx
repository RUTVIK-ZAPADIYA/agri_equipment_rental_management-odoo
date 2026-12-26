import { lazy } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../store/auth';
import { EmptyState } from '../components/common';
import { Button } from '../components/ui/button';
import { AppLayout } from '../layouts/AppLayout';
import { areas } from '../modules/operations';
import { modules } from '../modules/config';
// Each page is its own download, so opening one module never loads the rest.
const page = (load, name) =>
  lazy(() => load().then((m) => ({ default: m[name] })));
const Dashboard = page(() => import('../pages/Dashboard'), 'Dashboard');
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

function Guard({ permission, children }) {
  const allowed = useAuth((s) => s.can(permission));
  return allowed ? (
    children
  ) : (
    <EmptyState
      title="Access restricted"
      description="Your role does not have permission to open this section."
    />
  );
}
const guarded = (permission, element) => (
  <Guard permission={permission}>{element}</Guard>
);

export default function WorkspaceRoutes() {
  const home = useAuth((s) => (s.can('dashboard:read') ? '/' : '/equipment'));
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route
          index
          element={
            home === '/' ? <Dashboard /> : <Navigate to={home} replace />
          }
        />
        <Route path="/login" element={<Navigate to={home} replace />} />
        <Route path="/operations" element={<OperationsDashboard />} />
        <Route
          path="/bookings"
          element={guarded('farmers:read', <Bookings />)}
        />
        <Route
          path="/reports"
          element={guarded('accounts:write', <Reports />)}
        />
        <Route
          path="/analytics"
          element={guarded('accounts:write', <Analytics />)}
        />
        <Route path="/roles" element={guarded('users:read', <Roles />)} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/settings" element={<Settings />} />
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
