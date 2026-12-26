import {
  BadgeCheck,
  Bot,
  Boxes,
  ClipboardCheck,
  Inbox,
  MailWarning,
  OctagonAlert,
  PackageOpen,
  Siren,
  TimerReset,
  Wrench,
} from 'lucide-react';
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
    permission: 'bookings:approve',
    tone: 'info',
  },
  {
    id: 'decisions',
    label: 'Requests automation could not place',
    icon: Bot,
    to: '/automation?tab=queue',
    path: '/automation/queue',
    count: (data) => data.attention.length,
    permission: 'bookings:approve',
    tone: 'warning',
  },
  {
    id: 'proposals',
    label: 'Schedule changes to approve',
    icon: TimerReset,
    to: '/automation?tab=proposals',
    path: '/operations/proposals',
    params: { status: 'Open' },
    permission: 'dispatch:write',
    tone: 'warning',
  },
  {
    id: 'undelivered',
    label: 'Emails not delivered',
    icon: MailWarning,
    to: '/automation?tab=deliveries&status=Failed',
    path: '/operations/deliveries',
    params: { status: 'Failed' },
    permission: 'automation:read',
    tone: 'warning',
  },
  {
    id: 'verification',
    label: 'Jobs to verify',
    icon: ClipboardCheck,
    to: '/jobs?status=Awaiting+verification',
    path: '/operations/jobs',
    params: { status: 'Awaiting verification' },
    permission: 'jobs:verify',
    tone: 'info',
  },
  {
    id: 'reports',
    label: 'New breakdown reports',
    icon: Siren,
    to: '/maintenance?status=Reported',
    path: '/operations/repairs',
    params: { status: 'Reported' },
    permission: 'maintenance:work',
    tone: 'danger',
  },
  {
    id: 'approvals',
    label: 'Repairs to approve',
    icon: BadgeCheck,
    to: '/maintenance?status=Awaiting+approval',
    path: '/operations/repairs',
    params: { status: 'Awaiting approval' },
    permission: 'maintenance:verify',
    tone: 'info',
  },
  {
    id: 'partRequests',
    label: 'Spare part requests',
    icon: PackageOpen,
    to: '/inventory?tab=partRequests&status=Requested',
    path: '/operations/partRequests',
    params: { status: 'Requested' },
    permission: 'stock:write',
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
          .get(c.path, {
            params: c.count ? undefined : { ...c.params, limit: 1 },
            signal,
          })
          .then(({ data }) => ({
            ...c,
            count: c.count ? c.count(data.data) : data.data.pagination.total,
          })),
      ),
    ),
  );
}
