import { notifyHolders } from '../../services/notify.js';
import { dispatch } from './eventDispatcher.js';
import { deliver } from './notificationEngine.js';
import { deliverPush } from './push.js';
import { active, available, getSettings } from './settings.js';
const second = 1000;
const day = 86400000;
/** People hear about each kind of failure once a day; the log keeps them all. */
const failed = (kind, text) => (row) =>
  notifyHolders(
    'automation:retry',
    kind,
    text(row) + (row.error ? ' ' + row.error : ''),
    {
      event: 'automation.failed',
      key: `failure:${kind}:${row.type || row.event}:${Math.floor(Date.now() / day)}`,
    },
  );
export const runEvents = () =>
  dispatch({
    onFailed: failed(
      'Background step failed',
      (e) =>
        `${e.type} · ${e.entity?.label || ''} could not be completed. The next pass tries again.`,
    ),
  });
export const runDeliveries = () =>
  deliver({
    onFailed: failed(
      'Email could not be delivered',
      (d) => `${d.subject} to ${d.recipient.name || d.recipient.address}.`,
    ),
  });
/** Repeats a pass until stopped, never two at once in this process. */
function every(milliseconds, name, work) {
  let timer;
  let stopped = false;
  let current = Promise.resolve();
  const tick = async () => {
    try {
      await work();
    } catch (error) {
      console.error(`Automation (${name}) failed:`, error.message);
    }
    if (!stopped) schedule();
  };
  const schedule = () => {
    timer = setTimeout(() => (current = tick()), milliseconds);
    timer.unref();
  };
  current = tick();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await current;
  };
}
const whenActive = (work) => async () => {
  const settings = await getSettings();
  if (active(settings)) await work(settings);
};
/**
 * Background work, started by server.js only. Everything it does is stored
 * first, so stopping it at any moment loses nothing.
 */
export function startAutomation(passes = []) {
  if (!available()) {
    console.warn(
      'Automation is off: MongoDB is not a replica set, so bookings stay manual.',
    );
    return async () => {};
  }
  const stops = [
    every(2 * second, 'events', whenActive(runEvents)),
    // Messages already promised still go out while decisions are paused.
    every(5 * second, 'email', runDeliveries),
    every(2 * second, 'push', () => deliverPush()),
    ...passes.map(([ms, name, work]) => every(ms, name, whenActive(work))),
  ];
  return () => Promise.all(stops.map((stop) => stop()));
}
