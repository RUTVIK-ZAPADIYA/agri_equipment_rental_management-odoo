import { z } from 'zod';
import { Booking } from '../../models/index.js';
import { atomic } from '../../config/db.js';
import { id } from '../../validators/resources.js';
import { assert } from '../../utils/errors.js';
import { audit } from '../../services/audit.js';
import { indiaTime, notify } from '../../services/notify.js';
import { withdraw } from '../operations/reservations.js';
import { emit } from '../automation/eventDispatcher.js';
import { bookingValues, farmerFacts, related } from '../automation/describe.js';
import { emailFarmer } from '../automation/notificationEngine.js';
import { allows } from '../../config/permissions.js';
const needed = {
  confirm: 'bookings:approve',
  cancel: 'bookings:cancel',
  reschedule: 'bookings:write',
};
const outcome = {
  confirm: 'Booking confirmed',
  cancel: 'Booking cancelled',
  reschedule: 'Booking rescheduled',
};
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
  assert(
    allows(req.user, needed[data.action]),
    403,
    'You do not have permission for this action.',
  );
  return atomic(async (session) => {
    const b = await Booking.findById(bookingId).session(session);
    assert(b, 404, 'Booking not found.');
    return applyChange(req, b, data, session);
  });
}
/**
 * Applies a change that the caller may make. A farmer cancelling in the portal
 * uses it as well, without a signed-in team member.
 */
export async function applyChange(req, b, data, session) {
  const actor = req.user?._id;
  assert(
    ['Pending', 'Confirmed'].includes(b.status),
    409,
    b.status === 'In Progress'
      ? 'Work has started, so this booking can no longer be changed.'
      : 'This booking is already closed.',
  );
  // The automatic queue may have been faster than the person.
  assert(
    data.action !== 'confirm' || b.status === 'Pending',
    409,
    'This booking is already confirmed.',
  );
  assert(
    !b.allocated || data.action === 'cancel',
    409,
    'Release the machine and operator first, or use “Move to a new time”.',
  );
  const before = { status: b.status, startAt: b.startAt, endAt: b.endAt };
  const event = {
    action: data.action,
    reason: data.reason,
    actor,
    at: new Date(),
    previousStart: b.startAt,
    previousEnd: b.endAt,
  };
  if (data.action === 'confirm') {
    b.status = 'Confirmed';
    // A person took the decision, so automation leaves the rest to people.
    if (b.queue?.state) b.set('queue.state', 'Manual');
  }
  if (data.action === 'cancel') {
    // The machine and operator become free in the same step.
    if (b.allocated) await withdraw(b, session, data.reason);
    b.status = 'Cancelled';
    b.set('queue.state', undefined);
  }
  if (data.action === 'reschedule') {
    assert(
      Date.parse(data.startAt) > Date.now() &&
        Date.parse(data.endAt) > Date.parse(data.startAt),
      422,
      'Select a future time window.',
    );
    b.startAt = data.startAt;
    b.endAt = data.endAt;
    if (b.queue?.state && b.status === 'Pending') {
      // A new time is a fresh chance; the place in the queue stays the same.
      b.set('queue.state', 'Queued');
      b.set('queue.code', undefined);
      b.set('queue.reason', undefined);
      b.set('queue.attempts', 0);
    }
  }
  b.history.push(event);
  await b.save({ session });
  await audit(req, data.action, 'bookings', b, session, {
    before,
    after: { status: b.status, startAt: b.startAt, endAt: b.endAt },
  });
  const about = await related(b);
  await emailFarmer(
    about.farmer,
    {
      confirm: 'booking.confirmed',
      cancel: 'booking.cancelled',
      reschedule: 'booking.rescheduled',
    }[data.action],
    {
      session,
      values: bookingValues(b, about),
      facts: farmerFacts(
        b,
        about,
        [
          data.action === 'reschedule' && [
            'Previous time',
            indiaTime(event.previousStart),
          ],
          ['Reason', data.reason],
        ].filter(Boolean),
      ),
      record: b,
    },
  );
  await emit(
    data.action === 'cancel' ? 'resources.freed' : 'booking.requested',
    b,
    { session, actor },
  );
  if (b.createdBy && !b.createdBy.equals(actor))
    await notify(
      [b.createdBy],
      outcome[data.action],
      `${b.number} · ${indiaTime(b.startAt)}${data.reason ? ' · ' + data.reason : ''}`,
      {
        session,
        event: 'booking.changed',
        record: b,
        path: `/bookings?find=${b.number}`,
      },
    );
  return b;
}
