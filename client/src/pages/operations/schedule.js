const minute = 60000;
const hour = 60 * minute;
export const midnight = (value) => {
  const at = new Date(value);
  at.setHours(0, 0, 0, 0);
  return at;
};
export const shift = (value, days) => {
  const at = new Date(value);
  at.setDate(at.getDate() + days);
  return at;
};
const finishedWork = [
  'Awaiting confirmation',
  'Awaiting verification',
  'Returned',
  'Completed',
];
const isDone = (booking) =>
  booking.status === 'Completed' || finishedWork.includes(booking.work);
/**
 * The reservations worth showing: planned and running ones, and those of
 * finished work. A machine or operator that was replaced before the work began
 * is released too, so of released ones only the last set of a booking counts.
 */
export function visibleSlots(slots, bookings) {
  const latest = new Map();
  for (const s of slots) {
    const id = s.booking?._id;
    const made = Date.parse(s.createdAt) || 0;
    if (made > (latest.get(id) ?? -1)) latest.set(id, made);
  }
  return slots.filter((s) => {
    if (s.status === 'Assigned') return true;
    const booking = bookings.get(s.booking?._id);
    return (
      booking &&
      isDone(booking) &&
      !['Reassigned', 'Cancelled'].includes(s.duty) &&
      // Everything reserved together is saved within moments.
      latest.get(booking._id) - (Date.parse(s.createdAt) || 0) < 5000
    );
  });
}
/** How a booking stands now: a tone for the colour, and words when they matter. */
export function stateOf(slot, booking, now) {
  if (slot.status !== 'Assigned' || (booking && isDone(booking)))
    return { tone: 'done', label: 'Finished' };
  if (booking?.status === 'In Progress')
    return Date.parse(booking.endAt) < now
      ? { tone: 'late', label: 'Running over' }
      : { tone: 'running', label: 'In progress' };
  if (
    booking?.status === 'Confirmed' &&
    Date.parse(booking.startAt) < now - 15 * minute
  )
    return { tone: 'late', label: 'Not started' };
  return { tone: 'planned', label: 'Planned' };
}
/** The planned reservations of one row that overlap another one in time. */
export function overlapping(slots) {
  const open = slots.filter((s) => s.status === 'Assigned');
  return new Set(
    open
      .filter((a) =>
        open.some(
          (b) =>
            a !== b &&
            new Date(a.startAt) < new Date(b.endAt) &&
            new Date(b.startAt) < new Date(a.endAt),
        ),
      )
      .map((s) => s._id),
  );
}
/** Puts items that would cover each other on separate lines. */
export function layLanes(items) {
  const lanes = [];
  const placed = [...items]
    .sort((a, b) => a.from - b.from || a.at - b.at)
    .map((item) => {
      let lane = lanes.findIndex((to) => to <= item.from);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = item.to;
      return { ...item, lane };
    });
  return { placed, count: Math.max(1, lanes.length) };
}
/** First and last day column of a period, for the week. */
export function dayColumns(startAt, endAt, days) {
  const from = days.findLastIndex((d) => d <= new Date(startAt));
  // Work that ends at midnight does not reach into the next day.
  const last = days.findLastIndex((d) => d < new Date(endAt));
  return { from: Math.max(0, from), to: Math.max(0, from, last) + 1 };
}
/** The hours a day view shows: the working day, wider when work needs it. */
export function hoursShown(slots, day) {
  const hours = (value) =>
    Math.max(0, Math.min(24, (new Date(value) - day) / hour));
  let from = 6;
  let to = 20;
  for (const s of slots) {
    from = Math.min(from, Math.floor(hours(s.startAt)));
    to = Math.max(to, Math.ceil(hours(s.endAt)));
  }
  return { from: from - (from % 2), to: to + (to % 2) };
}
