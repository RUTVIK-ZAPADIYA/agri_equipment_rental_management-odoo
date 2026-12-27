import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from './store/auth';
import { EmptyState, Loading, Toasts } from './components/common';
import { Button } from './components/ui/button';
import { FarmerConfirmation } from './pages/FarmerConfirmation';
import { RentalRequest } from './pages/RentalRequest';
import { BillPage } from './pages/BillPage';
import { portals, resolve } from './portals/config';
const Landing = lazy(() => import('./modules/landing/Landing'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
// Each role downloads only its own portal.
const screens = {
  Owner: lazy(() => import('./portals/OwnerPortal')),
  Manager: lazy(() => import('./portals/ManagerPortal')),
  Staff: lazy(() => import('./portals/StaffPortal')),
  Operator: lazy(() => import('./portals/operator/OperatorPortal')),
  Mechanic: lazy(() => import('./portals/MechanicPortal')),
};
// Farmers sign in here with a session of their own, apart from the team's.
const FarmerPortal = lazy(() => import('./portals/farmer/FarmerPortal'));
// These open from a private link, without signing in.
const farmerPages = {
  '/field-confirmation': FarmerConfirmation,
  '/rental-request': RentalRequest,
  '/bill': BillPage,
};
const fallback = (
  <div className="initial-loading">
    <Loading rows={3} />
  </div>
);
export default function App() {
  if (/^\/farmer(\/|$)/.test(location.pathname))
    return (
      <Suspense fallback={fallback}>
        <FarmerPortal />
      </Suspense>
    );
  const Page = farmerPages[location.pathname] || Workspace;
  return <Page />;
}
function Workspace() {
  const { user, loading, initialize, clear } = useAuth();
  useEffect(() => {
    initialize();
    // Someone opened from the phone's memory is checked as soon as there is a connection.
    const recheck = () => {
      if (useAuth.getState().connectionError) initialize();
    };
    window.addEventListener('session-expired', clear);
    window.addEventListener('online', recheck);
    return () => {
      window.removeEventListener('session-expired', clear);
      window.removeEventListener('online', recheck);
    };
  }, [initialize, clear]);
  return (
    <>
      <Suspense fallback={fallback}>
        {loading ? (
          fallback
        ) : user ? (
          <Portal key={user._id + user.role} role={user.role} />
        ) : (
          <BrowserRouter>
            <PublicPages />
          </BrowserRouter>
        )}
      </Suspense>
      <Toasts />
    </>
  );
}
function settle(role) {
  const place = resolve(role, window.location);
  if (place.redirect) window.history.replaceState(null, '', place.redirect);
  return place;
}
/**
 * The portal address is the router's base, so pages link to “/farmers” and stay
 * inside whichever portal they are shown in.
 */
function Portal({ role }) {
  const [visit, setVisit] = useState(() => ({ id: 0, ...settle(role) }));
  useEffect(() => {
    // The back button can leave the portal; bring it back or explain why not.
    const moved = () => {
      const place = resolve(role, window.location);
      if (place.forbidden || place.redirect)
        setVisit((v) => ({ id: v.id + 1, ...settle(role) }));
      else setVisit((v) => (v.forbidden ? { id: v.id + 1, open: true } : v));
    };
    window.addEventListener('popstate', moved);
    return () => window.removeEventListener('popstate', moved);
  }, [role]);
  const { base } = portals[role];
  if (visit.forbidden)
    return (
      <main className="initial-loading">
        <EmptyState
          title="Access denied"
          description={`This address belongs to another portal. You are signed in as ${role}.`}
          action={
            <Button asChild>
              <a href={base + '/'}>Go to your workspace</a>
            </Button>
          }
        />
      </main>
    );
  const Screen = screens[role];
  return (
    <BrowserRouter key={visit.id} basename={base}>
      <Screen />
    </BrowserRouter>
  );
}

// Signed-out deep links show the login page and keep their address, so a
// successful sign-in continues to the page that was requested.
function PublicPages() {
  const home = useLocation().pathname === '/';
  useEffect(() => {
    if (!home) window.scrollTo(0, 0);
  }, [home]);
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={home ? 'site' : 'login'}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
      >
        {home ? <Landing /> : <LoginPage />}
      </motion.div>
    </AnimatePresence>
  );
}
