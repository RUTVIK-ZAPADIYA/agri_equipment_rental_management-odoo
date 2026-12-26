import { z } from 'zod';
import { Booking } from '../../models/index.js';
import { atomic } from '../../config/db.js';
import { id } from '../../validators/resources.js';
import { assert } from '../../utils/errors.js';
import { audit } from '../../services/audit.js';
export const transitionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('confirm') }).strict(),
  z
    .object({
      action: z.literal('cancel'),
      reason: z.string().trim().min(2).max(500),
    })
    .strict(),
  z
    .object({
      action: z.literal('reschedule'),
      reason: z.string().trim().min(2).max(500),
      startAt: z.iso.datetime(),
      endAt: z.iso.datetime(),
    })
    .strict(),
]);
export async function changeBooking(req) {
  const data = transitionSchema.parse(req.body),
    bookingId = id.parse(req.params.id);
  return atomic(async (session) => {
    const b = await Booking.findById(bookingId).session(session);
    assert(b, 404, 'Booking not found.');
    assert(
      ['Pending', 'Confirmed'].includes(b.status) && !b.allocated,
      409,
      'Release any allocation and use an open booking.',
    );
    const event = {
      action: data.action,
      reason: data.reason,
      actor: req.user._id,
      at: new Date(),
      previousStart: b.startAt,
      previousEnd: b.endAt,
    };
    if (data.action === 'confirm') {
      assert(
        b.status === 'Pending',
        409,
        'Only pending bookings can be confirmed.',
      );
      b.status = 'Confirmed';
    }
    if (data.action === 'cancel') b.status = 'Cancelled';
    if (data.action === 'reschedule') {
      assert(
        Date.parse(data.startAt) > Date.now() &&
          Date.parse(data.endAt) > Date.parse(data.startAt),
        422,
        'Select a future time window.',
      );
      b.startAt = data.startAt;
      b.endAt = data.endAt;
    }
    b.history.push(event);
    await b.save({ session });
    await audit(req, data.action, 'bookings', b, session);
    return b;
  });
}
