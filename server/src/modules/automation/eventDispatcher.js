import { AutomationEvent } from './models.js';
import { about } from './auditManager.js';
import { available } from './settings.js';
import { claim, fail } from './retryManager.js';
const handlers = new Map();
/** What reacts to an event. Handlers must be safe to run more than once. */
export const on = (types, handler) => {
  for (const type of [types].flat())
    handlers.set(type, [...(handlers.get(type) || []), handler]);
};
/**
 * Stores an event in the caller's transaction. If the change rolls back, the
 * event never existed; if it commits, the event is handled even after a crash.
 */
export async function emit(
  type,
  record,
  { session, key, payload, actor } = {},
) {
  if (!available()) return;
  const event = { type, entity: about(record), payload, actor };
  if (!key) return void (await AutomationEvent.create([event], { session }));
  await AutomationEvent.updateOne(
    { key },
    { $setOnInsert: event },
    { upsert: true, session },
  );
}
export async function dispatch({ limit = 50, maxAttempts = 8, onFailed } = {}) {
  let handled = 0;
  while (handled < limit) {
    const event = await claim(AutomationEvent, 'Processing');
    if (!event) break;
    handled += 1;
    try {
      const notes = [];
      for (const handler of handlers.get(event.type) || [])
        notes.push(await handler(event));
      await AutomationEvent.updateOne(
        { _id: event._id, status: 'Processing', attempts: event.attempts },
        {
          $set: {
            status: 'Done',
            completedAt: new Date(),
            result: notes.filter(Boolean).join(' · ').slice(0, 500),
          },
          $unset: { error: 1, leaseUntil: 1 },
        },
      );
    } catch (error) {
      if (await fail(event, error, { maxAttempts })) await onFailed?.(event);
    }
  }
  return handled;
}
