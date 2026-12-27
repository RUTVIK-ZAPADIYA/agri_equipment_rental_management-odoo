import { expect, test } from '@jest/globals';
import {
  dayColumns,
  hoursShown,
  layLanes,
  midnight,
  overlapping,
  shift,
  stateOf,
  visibleSlots,
} from '../src/pages/operations/schedule';

const start = midnight('2026-12-27T12:00:00');
const at = (day, hour) => {
  const value = shift(start, day);
  value.setHours(hour);
  return value.toISOString();
};
const slot = (id, from, to, more) => ({
  _id: id,
  status: 'Assigned',
  startAt: from,
  endAt: to,
  ...more,
});
const days = Array.from({ length: 7 }, (_, i) => shift(start, i));

test('a booking fills the days it touches, and midnight does not start another', () => {
  expect(dayColumns(at(1, 8), at(1, 12), days)).toEqual({ from: 1, to: 2 });
  expect(dayColumns(at(1, 8), at(2, 8), days)).toEqual({ from: 1, to: 3 });
  expect(dayColumns(at(1, 8), at(2, 0), days)).toEqual({ from: 1, to: 2 });
  // Longer than the week shown, on both sides.
  expect(dayColumns(at(-2, 8), at(9, 8), days)).toEqual({ from: 0, to: 7 });
});

test('two jobs on one day are stacked but only a real overlap is a conflict', () => {
  const morning = slot('a', at(0, 8), at(0, 11));
  const later = slot('b', at(0, 12), at(0, 15));
  const clash = slot('c', at(0, 14), at(0, 16));
  const lanes = layLanes(
    [later, morning].map((s) => ({
      ...dayColumns(s.startAt, s.endAt, days),
      at: +new Date(s.startAt),
      slot: s,
    })),
  );
  expect(lanes.count).toBe(2);
  expect(lanes.placed.map((p) => p.slot._id)).toEqual(['a', 'b']);
  expect(overlapping([morning, later]).size).toBe(0);
  expect([...overlapping([morning, later, clash])]).toEqual(['b', 'c']);
});

test('finished work stays, resources that were replaced or withdrawn do not', () => {
  const released = (id, booking, createdAt, more) =>
    slot(id, at(0, 8), at(0, 11), {
      status: 'Released',
      booking: { _id: booking },
      createdAt,
      ...more,
    });
  const bookings = new Map([
    ['done', { _id: 'done', status: 'Completed' }],
    ['open', { _id: 'open', status: 'Confirmed' }],
  ]);
  const shown = visibleSlots(
    [
      released('old', 'done', at(-3, 8)),
      released('tractor', 'done', at(-2, 8)),
      released('rotavator', 'done', at(-2, 8)),
      released('withdrawn', 'open', at(-2, 8)),
      released('other', 'elsewhere', at(-2, 8)),
      slot('planned', at(1, 8), at(1, 9)),
    ],
    bookings,
  );
  expect(shown.map((s) => s._id)).toEqual(['tractor', 'rotavator', 'planned']);
});

test('late starts and overruns stand out', () => {
  const s = slot('a', at(0, 8), at(0, 11));
  const booking = { status: 'Confirmed', startAt: at(0, 8), endAt: at(0, 11) };
  const tone = (status, hour) =>
    stateOf(s, { ...booking, status }, Date.parse(at(0, hour))).tone;
  expect(tone('Confirmed', 7)).toBe('planned');
  expect(tone('Confirmed', 9)).toBe('late');
  expect(tone('In Progress', 9)).toBe('running');
  expect(tone('In Progress', 12)).toBe('late');
  expect(tone('Completed', 12)).toBe('done');
});

test('the day view widens only when work lies outside the working day', () => {
  expect(hoursShown([], start)).toEqual({ from: 6, to: 20 });
  expect(hoursShown([slot('a', at(0, 5), at(1, 5))], start)).toEqual({
    from: 4,
    to: 24,
  });
});
