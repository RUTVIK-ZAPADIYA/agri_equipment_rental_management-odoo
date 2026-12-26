import { Notification, User } from '../models/index.js';
import { allows } from '../config/permissions.js';
import { emailTeam } from '../modules/automation/notificationEngine.js';
import { queuePush } from '../modules/automation/push.js';
import { getSettings } from '../modules/automation/settings.js';
// These also reach a device whose portal is closed.
const pushed = ['duty.assigned'];
export const indiaTime = (value) =>
  new Date(value).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }) + ' IST';
/**
 * Writes one notification per person. With a `key`, each person receives that
 * alert once however often it is raised. With an `event`, an email copy is
 * queued in the same transaction, unless the Owner switched that message off.
 */
export async function notify(
  users,
  title,
  message,
  { session, key, event, record, facts, path } = {},
) {
  const people = [...new Set(users.filter(Boolean).map(String))];
  const text = {
    title,
    message: message.slice(0, 500),
    ...(event ? { event } : {}),
    ...(path ? { path } : {}),
  };
  if (!people.length) return;
  if (event) {
    const settings = await getSettings(session);
    await emailTeam(
      people,
      { event, title, text: message, facts, path, record, key },
      { session, settings },
    );
    if (settings.muted.inApp.includes(event)) return;
  }
  if (!key) {
    const notices = await Notification.create(
      people.map((user) => ({ user, ...text })),
      { session, ordered: true },
    );
    if (pushed.includes(event)) await queuePush(notices, session);
    return;
  }
  for (const user of people)
    await Notification.updateOne(
      { key: `${key}:${user}` },
      { $setOnInsert: { user, ...text } },
      { upsert: true, session },
    );
}
/** Active people who hold a permission. The Owner is told only when nobody else can act. */
export async function holders(permission, session = null) {
  const users = await User.find({ active: true, deletedAt: null })
    .select('role permissionGrants permissionRevokes')
    .session(session);
  const able = users.filter((u) => allows(u, permission));
  const team = able.filter((u) => u.role !== 'Owner');
  return (team.length ? team : able).map((u) => u._id);
}
export async function notifyHolders(
  permission,
  title,
  message,
  { except, ...options } = {},
) {
  const people = await holders(permission, options.session);
  await notify(
    people.filter((id) => String(id) !== String(except)),
    title,
    message,
    options,
  );
}
