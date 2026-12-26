import { processQueue } from './allocationEngine.js';
import { startAutomation } from './automationEngine.js';
import { on } from './eventDispatcher.js';
import { sendReminders } from './reminderEngine.js';
import { sendReports } from './reportEngine.js';
import { protectSchedule } from './schedulingEngine.js';
const minute = 60000;
const told = (name, tally) =>
  Object.entries(tally)
    .filter(([, count]) => count === true || count > 0)
    .map(([what, count]) => `${name} ${what}: ${count}`)
    .join(', ');
const busy = (tally) => {
  // The other server finishes first; the event stays queued until then.
  if (tally.skipped) throw new Error('Another allocation pass is running.');
  return tally;
};
const allocate = async () => told('requests', busy(await processQueue()));
const protect = async () => {
  const tally = await protectSchedule();
  return told('bookings', tally);
};
/** What follows from what. Every step reads the current state, so repeats are safe. */
on(['booking.requested', 'resources.freed', 'settings.changed'], allocate);
on(['machine.unavailable', 'schedule.disrupted'], async () =>
  [await protect(), await allocate()].filter(Boolean).join(', '),
);
/** The regular passes also catch anything no event announced. */
export const startWorkflows = () =>
  startAutomation([
    [
      minute,
      'schedule',
      async () => {
        await protectSchedule();
        await processQueue();
      },
    ],
    [5 * minute, 'reminders', (settings) => sendReminders(settings)],
    [5 * minute, 'reports', (settings) => sendReports(settings)],
  ]);
