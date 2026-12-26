import { randomUUID } from 'node:crypto';
import { AutomationLease } from './models.js';
const minute = 60000;
const me = randomUUID();
/** 1, 2, 4, 8 … minutes, never more than six hours. */
export const backoff = (attempt) =>
  Math.min(6 * 60 * minute, minute * 2 ** Math.max(0, attempt - 1));
/**
 * Takes the next due row for this process. A row whose lease ran out belonged
 * to a process that stopped, so it is picked up again.
 */
export function claim(
  model,
  busy,
  { lease = 2 * minute, now = new Date() } = {},
) {
  return model.findOneAndUpdate(
    {
      $or: [
        { status: 'Queued', nextAt: { $lte: now } },
        { status: busy, leaseUntil: { $lt: now } },
      ],
    },
    {
      $set: {
        status: busy,
        lastAttemptAt: now,
        leaseUntil: new Date(+now + lease),
      },
      $inc: { attempts: 1 },
    },
    { sort: { nextAt: 1, _id: 1 }, returnDocument: 'after' },
  );
}
/** Records a failed attempt: try again later, or stop and wait for a person. */
export async function fail(
  row,
  error,
  { maxAttempts, permanent = false, delay },
) {
  const stop = permanent || row.attempts >= maxAttempts;
  const { modifiedCount } = await row.constructor.updateOne(
    { _id: row._id, status: row.status, attempts: row.attempts },
    {
      $set: {
        status: stop ? 'Failed' : 'Queued',
        error: String(error?.message || error).slice(0, 500),
        nextAt: new Date(Date.now() + (delay ?? backoff(row.attempts))),
      },
      $unset: { leaseUntil: 1 },
    },
  );
  return stop && modifiedCount === 1;
}
async function take(name, ms) {
  try {
    await AutomationLease.findOneAndUpdate(
      { name, until: { $lt: new Date() } },
      { $set: { owner: me, until: new Date(Date.now() + ms) } },
      { upsert: true },
    );
    return true;
  } catch (error) {
    if (error.code === 11000) return false;
    throw error;
  }
}
/** Runs `work` only while no other process does the same, waiting a while if asked. */
export async function withLease(name, work, { ms = minute, wait = 0 } = {}) {
  const deadline = Date.now() + wait;
  while (!(await take(name, ms))) {
    if (Date.now() >= deadline) return { skipped: true };
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  const renew = () =>
    AutomationLease.updateOne(
      { name, owner: me },
      { $set: { until: new Date(Date.now() + ms) } },
    );
  const timer = setInterval(() => renew().catch(() => {}), ms / 3);
  timer.unref();
  try {
    return { result: await work() };
  } finally {
    clearInterval(timer);
    await AutomationLease.updateOne(
      { name, owner: me },
      { $set: { until: new Date(0) } },
    );
  }
}
