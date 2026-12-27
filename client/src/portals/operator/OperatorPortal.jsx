import { useEffect } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { OperatorLayout } from '../../layouts/OperatorLayout';
import { useLive, useLiveConnection } from '../../hooks/useLive';
import { prepareInstall } from '../../pwa/install';
import { useAuth } from '../../store/auth';
import { useToasts } from '../../store/toasts';
import {
  isNewJob,
  keepPushConnected,
  signalNewJob,
  usePermission,
} from './jobAlerts';
import { useField } from './store';
import { Today } from './Today';
import { Jobs } from './Jobs';
import { JobScreen } from './JobScreen';
import { Outbox } from './OutboxScreen';
import { Alerts } from './Alerts';
import { Account } from './Account';
// Every screen is imported directly: nothing may be left to download in a field.
export default function OperatorPortal() {
  const user = useAuth((s) => s.user._id);
  const toast = useToasts((s) => s.add);
  const navigate = useNavigate();
  const online = useField((s) => s.state === 'online');
  const allowed = usePermission((s) => s.state === 'granted');
  useEffect(() => {
    if (online && allowed) return keepPushConnected();
  }, [user, online, allowed]);
  useLiveConnection();
  useLive((notice) => {
    useField.getState().sync();
    // A new job has its own banner, which stays until it is answered.
    if (isNewJob(notice)) signalNewJob(notice, navigate);
    else if (notice && !document.hidden) toast(notice.title);
  });
  useEffect(() => {
    const opened = (event) => {
      if (event.data?.open) navigate(event.data.open);
    };
    navigator.serviceWorker?.addEventListener('message', opened);
    return () =>
      navigator.serviceWorker?.removeEventListener('message', opened);
  }, [navigate]);
  useEffect(() => {
    prepareInstall();
    const { open, sync, read } = useField.getState();
    open(user);
    const visible = () => {
      if (!document.hidden) sync();
    };
    const lost = () => useField.setState({ state: 'offline' });
    const fromWorker = (event) => {
      if (event.data === 'agridesk-outbox') read();
    };
    const timer = setInterval(visible, 45000);
    window.addEventListener('online', visible);
    window.addEventListener('offline', lost);
    document.addEventListener('visibilitychange', visible);
    navigator.serviceWorker?.addEventListener('message', fromWorker);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', visible);
      window.removeEventListener('offline', lost);
      document.removeEventListener('visibilitychange', visible);
      navigator.serviceWorker?.removeEventListener('message', fromWorker);
    };
  }, [user]);
  return (
    <Routes>
      <Route element={<OperatorLayout />}>
        <Route path="/dashboard" element={<Today />} />
        <Route path="/jobs" element={<Jobs />} />
        <Route path="/jobs/:id" element={<JobScreen />} />
        <Route path="/sync" element={<Outbox />} />
        <Route path="/alerts" element={<Alerts />} />
        <Route path="/account" element={<Account />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  );
}
