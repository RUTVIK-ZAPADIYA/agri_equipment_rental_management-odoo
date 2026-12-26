/**
 * Rules for sending entries that were saved on the phone. Pure logic: storage
 * and network are passed in, so the page, the service worker and the tests all
 * run exactly this code.
 *
 * An entry leaves the outbox only when the server has said it was accepted.
 */
const minute = 60000;
export const backoff = (attempts) =>
  Math.min(10 * minute, 5000 * 2 ** Math.max(0, attempts - 1));
/** What a reply means. Anything that is not clearly from our server counts as no connection. */
export function classify({ status, body } = {}) {
  if (!status) return 'offline';
  if (status >= 200 && status < 300)
    return body?.success === true ? 'sent' : 'offline';
  if (status === 401) return 'signin';
  if (status >= 500 || [408, 429].includes(status)) return 'retry';
  return body?.success === false ? 'rejected' : 'retry';
}
const independent = (e) => e.command === 'reportBreakdown';
/** Answers to a duty. They never hold up work, and are worthless once refused. */
const answers = {
  acknowledge: {
    from: ['Assigned'],
    state: 'Acknowledged',
    at: 'acknowledgedAt',
  },
  enRoute: {
    from: ['Assigned', 'Acknowledged'],
    state: 'En Route',
    at: 'enRouteAt',
  },
};
const answer = (e) => Object.hasOwn(answers, e.command);
/** Whether later entries of the same job must wait for this unsent one. */
function holds(entry) {
  if (answer(entry)) return false;
  if (entry.command === 'photo') return Boolean(entry.required);
  if (independent(entry)) return entry.state !== 'rejected';
  return true;
}
/** Sends one person's entries in the order they were made. Returns what stopped it, if anything. */
export async function flush({ store, send, user, onSent, now = Date.now }) {
  const held = new Set();
  // Only one job may be open at a time, so a new one waits for all earlier work.
  let blocked = false;
  const hold = (entry) => {
    if (!holds(entry)) return;
    held.add(entry.job);
    if (entry.command !== 'photo') blocked = true;
  };
  let sent = 0;
  const queue = (await store.list()).filter((e) => e.user === user);
  for (const entry of queue) {
    if (
      entry.state === 'rejected' ||
      entry.nextAt > now() ||
      (!independent(entry) && held.has(entry.job)) ||
      (entry.command === 'start' && blocked)
    ) {
      hold(entry);
      continue;
    }
    let reply;
    try {
      reply = await send(entry);
    } catch {
      reply = {};
    }
    const outcome = classify(reply);
    if (outcome === 'sent') {
      await onSent?.(entry, reply.body.data);
      await store.remove(entry.seq);
      sent += 1;
      continue;
    }
    if (outcome === 'offline' || outcome === 'signin')
      return { sent, stopped: outcome };
    const message = reply.body?.error?.message;
    if (outcome === 'rejected' && answer(entry)) {
      await store.remove(entry.seq);
      continue;
    }
    if (outcome === 'rejected') {
      const next = {
        ...entry,
        state: 'rejected',
        status: reply.status,
        error: message || 'The office system did not accept this entry.',
      };
      await store.put(next);
      hold(next);
      continue;
    }
    const attempts = entry.attempts + 1;
    await store.put({
      ...entry,
      attempts,
      nextAt: now() + backoff(attempts),
      error: message || 'The office system is busy.',
    });
    // A photo service that is down must not keep measurements on the phone.
    if (entry.command !== 'photo') return { sent, stopped: 'retry' };
    hold(entry);
  }
  return { sent, stopped: null };
}
const steps = {
  start: { from: 'Scheduled', to: 'In Progress' },
  progress: { from: 'In Progress', to: 'In Progress' },
  finish: { from: 'In Progress', to: 'Awaiting confirmation' },
  resubmit: { from: 'Returned', to: 'Awaiting confirmation' },
};
/** The job as it will look once this entry is accepted; unchanged if it no longer fits. */
export function applyEntry(job, { command, data, occurredAt, id }) {
  const reply = answers[command];
  if (reply)
    return job.status === 'Scheduled' && reply.from.includes(job.duty?.state)
      ? {
          ...job,
          duty: { ...job.duty, state: reply.state, [reply.at]: occurredAt },
        }
      : job;
  const step = steps[command];
  if (!step || step.from !== job.status) return job;
  const next = { ...job, status: step.to };
  if (command === 'start')
    return { ...next, startReading: data.startReading, startedAt: occurredAt };
  if (command === 'progress')
    return {
      ...next,
      progress: [...(job.progress || []), { ...data, _id: id, at: occurredAt }],
    };
  return {
    ...next,
    endReading: data.endReading,
    areaAcres: data.areaAcres,
    fuelLitres: data.fuelLitres ?? job.fuelLitres,
    notes: data.notes ?? job.notes,
    workingHours: Number((data.endReading - job.startReading).toFixed(6)),
    completedAt: command === 'finish' ? occurredAt : job.completedAt,
  };
}
/**
 * Jobs as the operator should see them: the server's version with waiting
 * entries on top. `unsent` marks every job whose status is only local.
 */
export function overlay(jobs, entries) {
  const meters = new Map();
  return jobs.map((job) => {
    const own = entries.filter((e) => e.job === job._id);
    let view = job;
    for (const entry of own) {
      if (entry.command === 'photo' || independent(entry)) continue;
      if (entry.state === 'rejected') break;
      view = applyEntry(view, entry);
    }
    const machine = view.equipment?._id;
    const meter = Math.max(
      view.equipment?.engineHours || 0,
      meters.get(machine) || 0,
    );
    if (machine) meters.set(machine, Math.max(meter, view.endReading || 0));
    return {
      ...view,
      equipment: view.equipment && { ...view.equipment, engineHours: meter },
      entries: own,
      unsent: own.length > 0,
      problem: own.find((e) => e.state === 'rejected') || null,
      queuedPhotos: own.filter((e) => e.command === 'photo').length,
    };
  });
}
/** Entries that make no sense without the given one, and are removed with it. */
export const dependants = (entry, entries) =>
  entry.command === 'start'
    ? entries.filter(
        (e) => e.job === entry.job && e.seq > entry.seq && !independent(e),
      )
    : [];
