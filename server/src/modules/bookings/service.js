import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { Booking, Farmer, Field, RentalService } from '../../models/index.js';
import { id } from '../../validators/resources.js';
import { assert } from '../../utils/errors.js';
import { atomic } from '../../config/db.js';
import { allows } from '../../config/permissions.js';
import { audit } from '../../services/audit.js';
import { indiaTime, notifyHolders } from '../../services/notify.js';
import { emit } from '../automation/eventDispatcher.js';
import { estimate, needsOperator } from '../automation/allocationEngine.js';
import { bookingValues, farmerFacts, related } from '../automation/describe.js';
import { emailFarmer } from '../automation/notificationEngine.js';
import { available } from '../automation/settings.js';
export const bookingSchema = z
  .object({
    farmer: id,
    field: id.optional(),
    service: id,
    startAt: z.iso.datetime({ offset: true }),
    endAt: z.iso.datetime({ offset: true }),
    quantity: z.number().positive().max(1e6),
    negotiatedRatePaise: z.number().int().nonnegative().max(1e9).optional(),
    groupReference: z.string().trim().max(100).optional(),
    source: z.enum(['Phone', 'Missed call', 'WhatsApp', 'Walk-in']).optional(),
    priority: z.number().int().min(1).max(3).optional(),
    season: z.string().trim().max(100).optional(),
    discountPaise: z.number().int().min(0).max(1e9).optional(),
    pricingReason: z.string().trim().max(500).optional(),
  })
  .strict();
export async function createBooking(req) {
  const data = bookingSchema.parse(req.body);
  assert(
    new Date(data.endAt) > new Date(data.startAt),
    422,
    'End time must follow start time.',
  );
  assert(
    new Date(data.startAt) >= new Date(),
    422,
    'Bookings must start in the future.',
  );
  return atomic((session) => placeRequest(req, data, session));
}
/**
 * Registers a rental request and puts it in the automatic queue. The website
 * uses it as well, without a signed-in person.
 */
export async function placeRequest(req, data, session) {
  assert(
    await Farmer.exists({ _id: data.farmer, deletedAt: null }).session(session),
    422,
    'Farmer is unavailable.',
  );
  if (data.field)
    assert(
      await Field.exists({
        _id: data.field,
        farmer: data.farmer,
        deletedAt: null,
      }).session(session),
      422,
      'Field must belong to this farmer.',
    );
  const service = await RentalService.findOne({
    _id: data.service,
    deletedAt: null,
    active: true,
  }).session(session);
  assert(service, 422, 'Rental service is unavailable.');
  assert(
    service.unit === 'Hour',
    409,
    'Set an hourly rate for this service first.',
  );
  if (data.discountPaise)
    assert(
      req.user && allows(req.user, 'rates:write'),
      403,
      'Discounts require pricing permission.',
    );
  if (data.negotiatedRatePaise !== undefined) {
    assert(
      req.user && allows(req.user, 'rates:write'),
      403,
      'Negotiated rates require owner or manager access.',
    );
    assert(
      data.groupReference && data.pricingReason?.length >= 3,
      422,
      'Negotiated group pricing requires a group reference and reason.',
    );
  }
  const { negotiatedRatePaise, ...input } = data;
  const agreedRatePaise = negotiatedRatePaise ?? service.currentRatePaise;
  const [booking] = await Booking.create(
    [
      {
        ...input,
        number: `BK-${randomUUID().slice(0, 12).toUpperCase()}`,
        agreedRatePaise,
        estimatePaise: estimate(
          data.quantity,
          agreedRatePaise,
          data.discountPaise,
        ),
        estimatedHours: data.quantity,
        rateUnit: 'Hour',
        toolHire: !needsOperator(service),
        rateVersion: service.rateVersion,
        createdBy: req.user?._id,
        requestedAt: new Date(),
        // Without transactions there is no automation; people confirm it.
        ...(available()
          ? { queue: { state: 'Queued', since: new Date() } }
          : {}),
      },
    ],
    { session },
  );
  await audit(req, 'create', 'bookings', booking, session);
  await notifyHolders(
    'bookings:approve',
    'New rental request',
    `${booking.number} · ${service.name} for ${indiaTime(booking.startAt)}`,
    {
      session,
      except: req.user?._id,
      event: 'request.new',
      record: booking,
      path: `/bookings?find=${booking.number}`,
    },
  );
  const about = await related(booking);
  await emailFarmer(about.farmer, 'request.received', {
    session,
    values: bookingValues(booking, about),
    facts: farmerFacts(booking, about),
    record: booking,
  });
  await emit('booking.requested', booking, {
    session,
    actor: req.user?._id,
    payload: { needsOperator: needsOperator(service) },
  });
  return booking;
}
