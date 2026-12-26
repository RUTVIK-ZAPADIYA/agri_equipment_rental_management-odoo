import { useApi } from './useApi';
import { useAuth } from '../store/auth';
/** The field work of one booking, for people who may see it. */
export function useJob(booking) {
  const allowed = useAuth((s) => s.can('jobs:work'));
  const { data, ...rest } = useApi(
    allowed && booking.work ? '/operations/jobs' : null,
    { search: booking.number, limit: 20 },
  );
  const job = data?.items.find(
    (j) => j.booking?._id === booking._id && j.status !== 'Cancelled',
  );
  return { ...rest, job };
}
