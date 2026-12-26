import * as M from '../models/index.js';
import { atomic } from '../config/db.js';
const hour = 3600000;
/** Acres done in an hour: as configured, else as measured in finished work. */
async function speedOf(service, session) {
  if (service.acresPerHour > 0) return service.acresPerHour;
  const bookings = await M.Booking.distinct('_id', {
    service: service._id,
    rateUnit: 'Acre',
  }).session(session);
  const [done] = await M.Job.aggregate([
    {
      $match: {
        booking: { $in: bookings },
        status: 'Completed',
        workingHours: { $gt: 0 },
        areaAcres: { $gt: 0 },
      },
    },
    {
      $group: {
        _id: null,
        acres: { $sum: '$areaAcres' },
        hours: { $sum: '$workingHours' },
      },
    },
  ]).session(session);
  return done ? done.acres / done.hours : 1;
}
async function convert(service, session) {
  const daily = service.unit === 'Day';
  const perHour = daily ? 1 / 24 : await speedOf(service, session);
  const { matchedCount } = await M.RentalService.updateOne(
    { _id: service._id, unit: service.unit },
    {
      $set: {
        unit: 'Hour',
        // Income per hour stays what it was. Small tools keep their paise.
        currentRatePaise: daily
          ? Math.round(service.currentRatePaise * perHour)
          : Math.round((service.currentRatePaise * perHour) / 100) * 100,
        rateVersion: service.rateVersion + 1,
        withOperator: service.withOperator ?? !daily,
      },
    },
    { session },
  );
  if (!matchedCount) return 0;
  const saved = await M.RentalService.findById(service._id).session(session);
  const owner = await M.User.findOne({ role: 'Owner' })
    .sort({ createdAt: 1 })
    .session(session);
  if (owner)
    await M.RentalRate.create(
      [
        {
          service: saved._id,
          ratePaise: saved.currentRatePaise,
          unit: 'Hour',
          version: saved.rateVersion,
          changedBy: owner._id,
          reason: `Changed from ${daily ? 'daily' : 'per-acre'} to hourly charging`,
        },
      ],
      { session },
    );
  // Work that has not started moves over at the price the farmer agreed to.
  const open = await M.Booking.find({
    service: service._id,
    rateUnit: service.unit,
    status: { $in: ['Pending', 'Confirmed'] },
  })
    .session(session)
    .lean();
  for (const b of open) {
    const booked = (b.endAt - b.startAt) / hour;
    const hours = Number(Math.min(b.quantity / perHour, booked).toFixed(2));
    await M.Booking.updateOne(
      { _id: b._id },
      {
        $set: {
          rateUnit: 'Hour',
          quantity: hours,
          estimatedHours: hours,
          agreedRatePaise: Math.round((b.agreedRatePaise * b.quantity) / hours),
          rateVersion: saved.rateVersion,
        },
        $push: {
          history: {
            action: 'hourly',
            reason: `Was ${b.quantity} ${service.unit.toLowerCase()}${b.quantity === 1 ? '' : 's'}. The estimate stays the same.`,
            at: new Date(),
          },
        },
      },
      { session },
    );
  }
  return open.length + 1;
}
/**
 * Moves services and work that has not started to hourly charging. Finished
 * work, work in progress and issued bills keep the unit they were agreed in.
 */
export async function chargeByHour() {
  await M.Booking.collection.updateMany(
    { rateUnit: 'Day', toolHire: { $exists: false } },
    { $set: { toolHire: true } },
  );
  let changed = 0;
  const others = await M.RentalService.find({
    unit: { $ne: 'Hour' },
  }).lean();
  for (const service of others)
    changed += await atomic((session) => convert(service, session));
  return changed;
}
