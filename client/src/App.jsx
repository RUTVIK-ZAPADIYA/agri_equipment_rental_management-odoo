import { lazy, Suspense, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from './store/auth';
import { Loading, Toasts } from './components/common';
import { FarmerConfirmation } from './pages/FarmerConfirmation';
const Landing = lazy(() => import('./modules/landing/Landing'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const WorkspaceRoutes = lazy(() => import('./routes/WorkspaceRoutes'));
export default function App() {
  return location.pathname === '/field-confirmation' ? (
    <FarmerConfirmation />
  ) : (
    <Workspace />
  );
}
function Workspace() {
  const { user, loading, initialize, clear } = useAuth();
  useEffect(() => {
    initialize();
    window.addEventListener('session-expired', clear);
    return () => window.removeEventListener('session-expired', clear);
  }, [initialize, clear]);
  const fallback = (
    <div className="initial-loading">
      <Loading rows={3} />
    </div>
  );
  return (
    <>
      <Suspense fallback={fallback}>
        {loading ? fallback : user ? <WorkspaceRoutes /> : <PublicPages />}
      </Suspense>
      <Toasts />
    </>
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
