import * as M from '../../models/index.js';
import { allows } from '../../config/permissions.js';
import { views } from '../operations/routes.js';
const live = { deletedAt: null };
const inView = (name, filter = {}) => ({
  model: views[name].model,
  permission: views[name].permission,
  filter: async (req) => ({
    ...views[name].filter,
    ...(await views[name].scope?.(req)),
    ...filter,
  }),
});
/** Work waiting for a person. The permission is the one that lets them do it. */
const checks = {
  requests: {
    model: M.Booking,
    permission: 'bookings:approve',
    filter: () => ({ status: 'Pending' }),
  },
  decisions: {
    model: M.Booking,
    permission: 'bookings:approve',
    // A pending request is already counted above.
    filter: () => ({
      status: 'Confirmed',
      allocated: { $ne: true },
      'queue.state': 'Attention',
    }),
  },
  proposals: inView('proposals', { status: 'Open' }),
  verification: {
    ...inView('jobs', { status: 'Awaiting verification' }),
    permission: 'jobs:verify',
  },
  reports: inView('repairs', { status: 'Reported' }),
  approvals: {
    ...inView('repairs', { status: 'Awaiting approval' }),
    permission: 'maintenance:verify',
  },
  partRequests: {
    ...inView('partRequests', { status: 'Requested' }),
    permission: 'stock:write',
  },
  service: inView('serviceDue'),
  stock: inView('lowStock'),
  breakdown: {
    model: M.Equipment,
    permission: 'equipment:read',
    filter: () => ({ ...live, status: 'Out of Service' }),
  },
};
/** Every count the person may see, in one answer. */
export async function attention(req) {
  const mine = Object.entries(checks).filter(([, c]) =>
    allows(req.user, c.permission),
  );
  return Object.fromEntries(
    await Promise.all(
      mine.map(async ([id, c]) => [
        id,
        await c.model.countDocuments(await c.filter(req)),
      ]),
    ),
  );
}
