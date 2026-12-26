import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { Booking, Farmer, Field, RentalService } from '../../models/index.js';
import { id } from '../../validators/resources.js';
import { assert } from '../../utils/errors.js';
import { atomic } from '../../config/db.js';
import { can } from '../../config/permissions.js';
import { audit } from '../../services/audit.js';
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
  return atomic(async (session) => {
    assert(
      await Farmer.exists({ _id: data.farmer, deletedAt: null }).session(
        session,
      ),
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
    if (data.discountPaise)
      assert(
        can(req.user.role, 'rates:write'),
        403,
        'Discounts require pricing permission.',
      );
    if (data.negotiatedRatePaise !== undefined) {
      assert(
        can(req.user.role, 'rates:write'),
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
    const [booking] = await Booking.create(
      [
        {
          ...input,
          number: `BK-${randomUUID().slice(0, 12).toUpperCase()}`,
          agreedRatePaise: negotiatedRatePaise ?? service.currentRatePaise,
          rateUnit: service.unit,
          rateVersion: service.rateVersion,
          createdBy: req.user._id,
        },
      ],
      { session },
    );
    await audit(req, 'create', 'bookings', booking, session);
    return booking;
  });
}
