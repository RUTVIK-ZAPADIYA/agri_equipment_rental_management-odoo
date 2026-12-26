import { cache, outboxStore as store } from './db.js';
import { applyEntry, dependants, flush } from './outbox.js';
// One background sync and one open page must never send the same queue at once.
let chain = Promise.resolve();
function exclusive(work) {
  if (globalThis.navigator?.locks)
    return navigator.locks.request('agridesk-outbox', work);
  const result = chain.then(work);
  chain = result.catch(() => {});
  return result;
}
const base = import.meta.env.VITE_API_URL || '/api/v1';
async function request(path, options = {}, timeout = 30000) {
  const response = await fetch(base + path, {
    credentials: 'include',
    cache: 'no-store',
    signal: AbortSignal.timeout(timeout),
    ...options,
  });
  return {
    status: response.status,
    body: await response.json().catch(() => null),
  };
}
export function send(entry) {
  const headers = {
    // The server remembers this ID, so a repeated send is answered, not repeated.
    'X-Operation-Id': entry.id,
    'X-Device-Time': new Date().toISOString(),
  };
  if (entry.command === 'photo') {
    const body = new FormData();
    body.append('image', entry.file, 'field.jpg');
    return request(
      `/operations/jobs/${entry.job}/photos`,
      { method: 'POST', headers, body },
      90000,
    );
  }
  return request('/operations/' + entry.command, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...entry.data,
      job: entry.job,
      ...(entry.command === 'reportBreakdown'
        ? {}
        : { occurredAt: entry.occurredAt, revision: entry.revision }),
    }),
  });
}
const workKey = (user) => 'work:' + user;
export const cachedWork = (user) => cache.get(workKey(user));
/** Keeps the cached job in step with an accepted entry until the next download. */
async function settle(user, entry, data) {
  const work = await cachedWork(user);
  if (!work) return;
  await cache.set(workKey(user), {
    ...work,
    jobs: work.jobs.map((job) =>
      job._id !== entry.job
        ? job
        : entry.command === 'photo'
          ? { ...job, photos: data.photos }
          : applyEntry(job, entry),
    ),
  });
}
/** Sends what is waiting, then downloads the current jobs. */
export const synchronize = (user) =>
  exclusive(async () => {
    const { sent, stopped } = await flush({
      store,
      send,
      user,
      onSent: (entry, data) => settle(user, entry, data),
    });
    if (stopped === 'offline' || stopped === 'signin')
      return { sent, state: stopped };
    const reply = await request('/portal/operator').catch(() => ({}));
    if (reply.status === 401) return { sent, state: 'signin' };
    if (reply.status !== 200 || reply.body?.success !== true)
      return {
        sent,
        state: reply.status ? 'error' : 'offline',
        error: reply.body?.error?.message,
      };
    await cache.set(workKey(user), reply.body.data);
    return { sent, state: 'online' };
  });
export const queueOf = async (user) =>
  (await store.list()).filter((e) => e.user === user);
export async function enqueue(entry) {
  await store.add({
    id: crypto.randomUUID(),
    occurredAt: new Date().toISOString(),
    state: 'waiting',
    attempts: 0,
    nextAt: 0,
    ...entry,
  });
}
/** Tries again now. A rejected entry keeps its ID: it was never applied. */
export const retryEntry = (seq, changes = {}) =>
  exclusive(async () => {
    const entry = await store.get(seq);
    if (!entry) return;
    await store.put({
      ...entry,
      ...changes,
      // Different content is a different submission.
      id: changes.data ? crypto.randomUUID() : entry.id,
      state: 'waiting',
      attempts: 0,
      nextAt: 0,
      error: null,
      status: null,
    });
  });
export const hurry = (user) =>
  exclusive(async () => {
    for (const entry of await queueOf(user))
      if (entry.state === 'waiting' && entry.nextAt)
        await store.put({ ...entry, nextAt: 0 });
  });
export const discardEntry = (seq) =>
  exclusive(async () => {
    const entry = await store.get(seq);
    if (!entry) return;
    for (const e of dependants(entry, await queueOf(entry.user)))
      await store.remove(e.seq);
    await store.remove(seq);
  });
// The signed-in operator, so the portal opens in a field without reception.
export const session = {
  get: () => cache.get('session').catch(() => undefined),
  set: (value) => cache.set('session', value).catch(() => {}),
  /** Forgets the person and their jobs. Unsent entries are deliberately kept. */
  clear: () => cache.clear().catch(() => {}),
};
