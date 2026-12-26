import {
  BadgeCheck,
  Boxes,
  ClipboardCheck,
  Inbox,
  OctagonAlert,
  PackageOpen,
  Route,
  Siren,
  TimerReset,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect } from 'react';
import { create } from 'zustand';
import { api } from '../services/api';
import { useAuth } from '../store/auth';
import { errorMessage } from '../utils/format';
const checks = [
  {
    id: 'requests',
    label: 'Rental requests to confirm',
    icon: Inbox,
    to: '/bookings?view=requests',
    tone: 'info',
  },
  {
    id: 'decisions',
    label: 'Bookings without a machine',
    icon: Route,
    to: '/bookings?view=queue',
    tone: 'warning',
  },
  {
    id: 'proposals',
    label: 'Schedule changes to approve',
    icon: TimerReset,
    to: '/dispatch',
    tone: 'warning',
  },
  {
    id: 'verification',
    label: 'Work to check',
    icon: ClipboardCheck,
    to: '/bookings?view=check',
    tone: 'info',
  },
  {
    id: 'reports',
    label: 'New breakdown reports',
    icon: Siren,
    to: '/maintenance?status=Reported',
    tone: 'danger',
  },
  {
    id: 'approvals',
    label: 'Repairs to approve',
    icon: BadgeCheck,
    to: '/maintenance?status=Awaiting+approval',
    tone: 'info',
  },
  {
    id: 'partRequests',
    label: 'Spare part requests',
    icon: PackageOpen,
    to: '/inventory?tab=partRequests&status=Requested',
    tone: 'info',
  },
  {
    id: 'service',
    label: 'Services due',
    icon: Wrench,
    to: '/maintenance?tab=serviceDue',
    tone: 'warning',
  },
  {
    id: 'stock',
    label: 'Parts low on stock',
    icon: Boxes,
    to: '/inventory?tab=lowStock',
    tone: 'warning',
  },
  {
    id: 'breakdown',
    label: 'Machines out of service',
    icon: OctagonAlert,
    to: '/equipment?status=Out+of+Service',
    tone: 'danger',
  },
];

const blank = { user: null, counts: null, error: null, pending: null };
const useCounts = create(() => blank);
/** Asks once, however many places on the page show the counts. */
async function load(user, fresh = true) {
  const state = useCounts.getState();
  if (state.user !== user) useCounts.setState({ ...blank, user });
  else if (!fresh && (state.pending || state.counts)) return;
  const pending = api.get('/attention');
  useCounts.setState({ pending });
  const current = () => useCounts.getState().pending === pending;
  try {
    const { data } = await pending;
    if (current())
      useCounts.setState({ counts: data.data, error: null, pending: null });
  } catch (err) {
    if (current())
      useCounts.setState({ error: errorMessage(err), pending: null });
  }
}
/** Work waiting for someone. The server counts only what this person may do. */
export function useAttention() {
  const user = useAuth((s) => s.user?._id || s.user?.id || s.user?.email);
  const state = useCounts();
  useEffect(() => {
    load(user, false);
  }, [user]);
  const own = state.user === user;
  const reload = useCallback(() => load(user), [user]);
  const counts = own ? state.counts : null;
  return {
    data:
      counts &&
      checks
        .filter((c) => c.id in counts)
        .map((c) => ({ ...c, count: counts[c.id] })),
    error: own ? state.error : null,
    reload,
  };
}
