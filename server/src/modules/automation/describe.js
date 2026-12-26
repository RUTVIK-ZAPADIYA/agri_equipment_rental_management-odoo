import * as M from '../../models/index.js';
import { indiaTime } from '../../services/notify.js';
export const units = (quantity, unit) =>
  `${Number(quantity.toFixed(2))} ${unit.toLowerCase()}${quantity === 1 ? '' : 's'}`;
/**
 * The people and places behind a booking, for messages and decisions. Reads
 * committed master data, so it needs no session.
 */
export async function related(booking) {
  const [farmer, field, service] = await Promise.all(
    [
      [M.Farmer, booking.farmer],
      [M.Field, booking.field],
      [M.RentalService, booking.service],
    ].map(([model, id]) => id && model.findById(id._id || id).lean()),
  );
  const village = await M.Village.findById(
    field?.village || farmer?.village,
  ).lean();
  return { farmer, field, service, village };
}
/** What an operator needs to do the work. Prices are left out on purpose. */
export function dutyFacts(booking, about, machines, instructions) {
  const { farmer, field, service, village } = about;
  const hours = (booking.endAt - booking.startAt) / 3600000;
  return [
    ['Booking', booking.number],
    ['Farmer', farmer?.name],
    ['Contact', farmer?.phone],
    ['Village', village?.name],
    ['Field', [field?.identifier, field?.location].filter(Boolean).join(' · ')],
    ['Service', service?.name],
    ['Machine', machines.map((m) => `${m.name} (${m.code})`).join(', ')],
    ['Start', indiaTime(booking.startAt)],
    ['End', indiaTime(booking.endAt)],
    ['Expected duration', units(hours, 'Hour')],
    ['Estimated work', units(booking.quantity, booking.rateUnit)],
    ['Instructions', instructions],
  ].filter(([, value]) => value);
}
export function farmerFacts(booking, about, extra = []) {
  return [
    ['Booking', booking.number],
    ['Service', about.service?.name],
    ['Start', indiaTime(booking.startAt)],
    ['End', indiaTime(booking.endAt)],
    [
      'Field',
      [about.field?.identifier, about.field?.location]
        .filter(Boolean)
        .join(' · '),
    ],
    ['Village', about.village?.name],
    ...extra,
  ].filter(([, value]) => value);
}
export const bookingValues = (booking, about) => ({
  booking: booking.number,
  service: about.service?.name,
});
