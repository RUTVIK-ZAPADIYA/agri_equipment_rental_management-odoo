import { AuditLog } from '../models/index.js';
const hidden = ['passwordHash', 'tokenVersion', 'updatedAt'];
const plain = (value) =>
  value === undefined ? null : JSON.parse(JSON.stringify(value));
/** Previous and new values of the fields that really changed, never credentials. */
export function difference(old, next) {
  const before = {};
  const after = {};
  for (const [key, value] of Object.entries(next)) {
    if (hidden.includes(key)) continue;
    const from = plain(old?.[key]);
    const to = plain(value);
    if (JSON.stringify(from) === JSON.stringify(to)) continue;
    before[key] = from;
    after[key] = to;
  }
  return Object.keys(after).length ? { before, after } : undefined;
}
export async function audit(
  req,
  action,
  resource,
  record,
  session = null,
  change = undefined,
) {
  return AuditLog.create(
    [
      {
        actor: req.user?._id,
        role: req.user?.role || (req.farmer && 'Farmer'),
        action,
        resource,
        resourceId: record?._id,
        summary: `${action}: ${record?.name || record?.identifier || record?.code || record?.number || record?.title || resource}`,
        requestId: req.requestId,
        ...(change ? { before: change.before, after: change.after } : {}),
      },
    ],
    { session },
  );
}
