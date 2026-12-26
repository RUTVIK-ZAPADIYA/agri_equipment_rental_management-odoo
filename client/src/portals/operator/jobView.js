import { useMemo } from 'react';
import { overlay } from './outbox.js';
import { useField } from './store.js';
import { date, time } from '../../utils/format';
/** Jobs as this operator should see them, unsent entries included. */
export function useJobs() {
  const work = useField((s) => s.work);
  const queue = useField((s) => s.queue);
  return useMemo(() => overlay(work?.jobs || [], queue), [work, queue]);
}
const dayOf = (value) => new Date(value).toDateString();
export function group(jobs, now = new Date()) {
  const today = now.toDateString();
  const planned = jobs.filter((j) => j.status === 'Scheduled');
  const due = planned.filter(
    (j) => dayOf(j.startAt) === today || new Date(j.startAt) < now,
  );
  return {
    current: jobs.find((j) => j.status === 'In Progress'),
    returned: jobs.filter((j) => j.status === 'Returned'),
    due,
    later: planned.filter((j) => !due.includes(j)),
    next: planned.find((j) => new Date(j.endAt) > now),
    submitted: jobs.filter((j) =>
      ['Awaiting confirmation', 'Awaiting verification'].includes(j.status),
    ),
    done: jobs.filter((j) => j.status === 'Completed').reverse(),
    stopped: jobs.filter((j) => j.status === 'Cancelled').reverse(),
  };
}
/** One word for the person doing the work: their duty first, then the job. */
export function stateOf({ status, duty }) {
  if (status === 'Scheduled') return duty?.state || status;
  if (status === 'Cancelled' && duty?.state === 'Reassigned')
    return 'Reassigned';
  return status;
}
/** Jobs under every day they cover, so work past midnight shows on both days. */
export function daysOf(jobs) {
  const days = new Map();
  for (const job of jobs.filter((j) => j.status !== 'Cancelled')) {
    const day = new Date(job.startAt);
    day.setHours(0, 0, 0, 0);
    for (; day < new Date(job.endAt); day.setDate(day.getDate() + 1)) {
      const key = day.toDateString();
      days.set(key, [...(days.get(key) || []), job]);
    }
  }
  return days;
}
/** The full weeks, Monday first, that show the month of a date. */
export function monthGrid(date) {
  const year = date.getFullYear();
  const month = date.getMonth();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const length = new Date(year, month + 1, 0).getDate();
  return Array.from(
    { length: Math.ceil((lead + length) / 7) * 7 },
    (_, i) => new Date(year, month, i - lead + 1),
  );
}
export const mapsLink = ({ village, field }) => {
  const place =
    village?.latitude != null && village?.longitude != null
      ? `${village.latitude},${village.longitude}`
      : [field?.location, village?.name, village?.district, village?.state]
          .filter(Boolean)
          .join(', ');
  return (
    place &&
    'https://www.google.com/maps/dir/?api=1&destination=' +
      encodeURIComponent(place)
  );
};
export const entryNames = {
  acknowledge: 'Duty acknowledged',
  enRoute: 'On the way',
  start: 'Start of work',
  progress: 'Progress entry',
  finish: 'Completed work',
  resubmit: 'Corrected measurements',
  photo: 'Photograph',
  reportBreakdown: 'Breakdown report',
};
/** Why a scheduled job cannot be started right now, or nothing. */
export function startBlocker(job, jobs, now = new Date()) {
  const open = jobs.find((j) => j.status === 'In Progress');
  if (open) return `Complete job ${open.number} first.`;
  if (now < new Date(job.startAt))
    return 'This job can be started once its booked time begins.';
  if (now >= new Date(job.endAt))
    return 'The booked time has passed. Ask the office to reschedule it.';
  return '';
}
export const when = (job) =>
  `${date(job.startAt)}, ${time(job.startAt)} – ${
    dayOf(job.startAt) === dayOf(job.endAt) ? '' : date(job.endAt) + ', '
  }${time(job.endAt)}`;
export const place = ({ field, village }) =>
  [field?.identifier, village?.name].filter(Boolean).join(', ');
