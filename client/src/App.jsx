import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './store/auth';
import { AppLayout } from './layouts/AppLayout';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { ResourcePage } from './pages/ResourcePage';
import { DetailPage } from './pages/DetailPage';
import { Bookings } from './pages/Bookings';
import { modules } from './modules/config';
import { Loading, Toasts, ErrorState, EmptyState } from './components/common';
import { Button } from './components/ui/button';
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
export default function App() {
  const { user, loading, initialize, clear, connectionError } = useAuth();
  useEffect(() => {
    initialize();
    window.addEventListener('session-expired', clear);
    return () => window.removeEventListener('session-expired', clear);
  }, [initialize, clear]);
  const home =
    user && (useAuth.getState().can('dashboard:read') ? '/' : '/equipment');
  return (
    <>
      {loading ? (
        <div className="initial-loading">
          <Loading rows={3} />
        </div>
      ) : connectionError ? (
        <div className="initial-loading">
          <ErrorState
            message="The API is unavailable. Check that the server and MongoDB are running."
            retry={initialize}
          />
        </div>
      ) : !user ? (
        <Login />
      ) : (
        <Routes>
          <Route element={<AppLayout />}>
            <Route
              index
              element={
                home === '/' ? <Dashboard /> : <Navigate to={home} replace />
              }
            />
            {Object.keys(modules).map((resource) => (
              <Route
                key={resource}
                path={`/${resource}`}
                element={
                  <Guard permission={`${resource}:read`}>
                    <ResourcePage key={resource} resource={resource} />
                  </Guard>
                }
              />
            ))}
            {Object.keys(modules)
              .filter((r) => r !== 'users')
              .map((resource) => (
                <Route
                  key={`${resource}-detail`}
                  path={`/${resource}/:id`}
                  element={
                    <Guard permission={`${resource}:read`}>
                      <DetailPage key={resource} resource={resource} />
                    </Guard>
                  }
                />
              ))}
            <Route
              path="/bookings"
              element={
                <Guard permission="farmers:read">
                  <Bookings />
                </Guard>
              }
            />
            <Route
              path="*"
              element={
                <EmptyState
                  title="Page not found"
                  description="This page is not part of your workspace."
                  action={
                    <Button onClick={() => window.location.assign(home)}>
                      Return to workspace
                    </Button>
                  }
                />
              }
            />
          </Route>
        </Routes>
      )}
      <Toasts />
    </>
  );
}
