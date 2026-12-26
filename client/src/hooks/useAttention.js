import { Boxes, Inbox, OctagonAlert, Wrench } from 'lucide-react';
import { useAsync } from './useApi';
import { api } from '../services/api';
import { useAuth } from '../store/auth';
const checks = [
  {
    id: 'requests',
    label: 'Rental requests to confirm',
    icon: Inbox,
    to: '/bookings?view=requests',
    path: '/bookings',
    params: { status: 'Pending' },
    permission: 'farmers:write',
    tone: 'info',
  },
  {
    id: 'service',
    label: 'Services due',
    icon: Wrench,
    to: '/maintenance?tab=serviceDue',
    path: '/operations/serviceDue',
    permission: 'maintenance:work',
    tone: 'warning',
  },
  {
    id: 'stock',
    label: 'Parts low on stock',
    icon: Boxes,
    to: '/inventory?tab=lowStock',
    path: '/operations/lowStock',
    permission: 'stock:write',
    tone: 'warning',
  },
  {
    id: 'breakdown',
    label: 'Machines out of service',
    icon: OctagonAlert,
    to: '/equipment?status=Out+of+Service',
    path: '/equipment',
    params: { status: 'Out of Service' },
    permission: 'equipment:read',
    tone: 'danger',
  },
];
export const attentionChecks = checks;
/** Live counts of work waiting for someone, limited to what the user may open. */
export function useAttention() {
  const can = useAuth((s) => s.can);
  const mine = checks.filter((c) => can(c.permission));
  return useAsync('attention:' + mine.map((c) => c.id).join(), (signal) =>
    Promise.all(
      mine.map((c) =>
        api
          .get(c.path, { params: { ...c.params, limit: 1 }, signal })
          .then(({ data }) => ({ ...c, count: data.data.pagination.total })),
      ),
    ),
  );
}
