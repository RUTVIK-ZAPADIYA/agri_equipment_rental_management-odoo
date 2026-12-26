import { create } from 'zustand';
import {
  cachedWork,
  discardEntry,
  enqueue,
  hurry,
  queueOf,
  retryEntry,
  synchronize,
} from './engine.js';
let again = false;
export const useField = create((set, get) => ({
  user: null,
  work: null,
  queue: [],
  loaded: false,
  syncing: false,
  // online | offline | signin | error
  state: 'online',
  error: null,
  storageError: false,
  /** Reads what is on this phone; the network is not involved. */
  read: async () => {
    const { user } = get();
    if (!user) return;
    try {
      const [work, queue] = await Promise.all([
        cachedWork(user),
        queueOf(user),
      ]);
      if (get().user === user)
        set({ work: work || null, queue, loaded: true, storageError: false });
    } catch {
      set({ loaded: true, storageError: true });
    }
  },
  open: async (user) => {
    if (get().user !== user)
      set({ user, work: null, queue: [], loaded: false, state: 'online' });
    await get().read();
    await get().sync();
  },
  sync: async () => {
    const { user, syncing } = get();
    if (!user) return;
    if (syncing) {
      again = true;
      return;
    }
    set({ syncing: true });
    try {
      do {
        again = false;
        const { state, error } = await synchronize(user);
        await get().read();
        set({ state, error });
        if (state === 'signin')
          window.dispatchEvent(new Event('session-expired'));
      } while (again && get().state === 'online');
    } catch {
      set({ storageError: true });
    } finally {
      set({ syncing: false });
    }
  },
  /** Saves first, sends second. Rejects when the phone could not store the entry. */
  submit: async (command, job, data, extra = {}) => {
    await enqueue({
      user: get().user,
      command,
      job: job._id,
      revision: job.revision,
      title: `${job.number} · ${job.farmer?.name || ''}`,
      data,
      ...extra,
    });
    await get().read();
    navigator.serviceWorker?.ready
      .then((r) => r.sync?.register('agridesk-outbox'))
      .catch(() => {});
    get().sync();
  },
  retry: async (seq, changes) => {
    await retryEntry(seq, changes);
    await get().read();
    get().sync();
  },
  sendNow: async () => {
    await hurry(get().user);
    await get().sync();
  },
  discard: async (seq) => {
    await discardEntry(seq);
    await get().read();
    get().sync();
  },
}));
