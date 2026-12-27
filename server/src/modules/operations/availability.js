import { z } from 'zod';
import * as M from '../../models/index.js';
import { form, id, one } from './shared.js';
export const windowFor = (booking, minutes) => ({
  startAt: new Date(booking.startAt - minutes * 60000),
  endAt: booking.endAt,
});
export const overlaps = ({ startAt, endAt }) => ({
  status: 'Assigned',
  startAt: { $lt: endAt },
  endAt: { $gt: startAt },
});
/**
 * Accounts that were switched off or removed. Their employee records stay, but
 * new work given to them would never appear in anyone's portal.
 */
export const closedAccounts = (session = null) =>
  M.User.distinct('_id', {
    $or: [{ active: false }, { deletedAt: { $ne: null } }],
  }).session(session);
export async function availability(query) {
  const { booking, travelMinutes, kind, search, limit } = form({
    booking: id,
    travelMinutes: z.coerce.number().int().min(0).max(1440),
    kind: z.enum(['operator', 'equipment']),
    search: z.string().max(100).default(''),
    limit: z.coerce.number().int().positive().max(100).default(30),
  }).parse(query);
  const b = await one(M.Booking, { _id: booking, status: 'Confirmed' }, null);
  // When a reserved booking is changed, its own machine and operator stay possible.
  const current =
    b.allocated &&
    (await M.MachineAssignment.findOne({ booking, status: 'Assigned' }));
  const filter = {
    ...overlaps(windowFor(b, current?.travelMinutes ?? travelMinutes)),
    booking: { $ne: b._id },
  };
  const match = {
    deletedAt: null,
    name: {
      $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      $options: 'i',
    },
  };
  if (kind === 'operator') {
    const taken = await M.OperatorAssignment.distinct('employee', filter);
    return M.Employee.find({
      ...match,
      _id: { $nin: taken },
      active: true,
      jobTitle: 'Operator',
      user: { $nin: await closedAccounts() },
    })
      .select('name phone')
      .sort({ name: 1 })
      .limit(limit);
  }
  const service = await one(M.RentalService, { _id: b.service }, null);
  const used = await M.MachineAssignment.distinct('equipment', filter);
  if (service.categories.length) match.category = { $in: service.categories };
  return M.Equipment.find({
    ...match,
    _id: { $nin: used },
    status: { $in: ['Available', 'Reserved', 'In Use'] },
  })
    .select('name code currentLocation')
    .sort({ engineHours: 1 })
    .limit(limit);
}
