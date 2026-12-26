const day = 86400000;
/** Start and end of the current day in India, where the business runs. */
export function today(now = Date.now()) {
  const start = Math.floor((now + 19800000) / day) * day - 19800000;
  return { start: new Date(start), end: new Date(start + day) };
}
export const runsToday = ({ start, end }) => ({
  startAt: { $lt: end },
  endAt: { $gt: start },
});
/** Bookings as lists show them. Prices are left out on purpose. */
export const bookingRows = (query, limit = 8) =>
  query
    .select(
      'number farmer service field startAt endAt status allocated priority source quantity rateUnit createdAt',
    )
    .populate('farmer', 'name phone')
    .populate('service', 'name')
    .populate('field', 'identifier location')
    .limit(limit)
    .lean();
