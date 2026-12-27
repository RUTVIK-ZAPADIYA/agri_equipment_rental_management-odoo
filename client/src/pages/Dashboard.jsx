import { useEffect } from 'react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { useAttention } from '../hooks/useAttention';
import { useBookingSheet } from '../hooks/useBookingSheet';
import { useLive } from '../hooks/useLive';
import { ErrorState, Loading, PageHeader } from '../components/common';
import { QuickCreate } from '../components/shell/QuickCreate';
import { Kpis } from './dashboard/Kpis';
import {
  Attention,
  BookingActivity,
  Revenue,
  RevenueTrend,
} from './dashboard/widgets';
const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12
    ? 'Good morning'
    : hour < 17
      ? 'Good afternoon'
      : 'Good evening';
};
export function Dashboard() {
  const user = useAuth((s) => s.user);
  const can = useAuth((s) => s.can);
  const { data, error, reload } = useApi('/dashboard');
  const attention = useAttention();
  const [open, sheet] = useBookingSheet(() => {
    reload();
    attention.reload();
  });
  useLive(reload);
  useEffect(() => {
    const refresh = setInterval(() => {
      if (!document.hidden) reload();
    }, 60000);
    return () => clearInterval(refresh);
  }, [reload]);
  if (!data)
    return error ? (
      <ErrorState message={error} retry={reload} />
    ) : (
      <Loading rows={8} />
    );
  return (
    <>
      <PageHeader title={`${greeting()}, ${user.name.split(' ')[0]}.`}>
        <QuickCreate />
      </PageHeader>
      <Kpis stats={data.stats} can={can} />
      <div className="widgets">
        <div className="widget small">
          <Attention />
        </div>
        <div className="widget large">
          <BookingActivity upcoming={data.upcoming} onOpen={open} />
        </div>
        <div className="widget">
          {can('accounts:write') ? (
            <Revenue />
          ) : (
            <RevenueTrend trend={data.trend} />
          )}
        </div>
      </div>
      {sheet}
    </>
  );
}
