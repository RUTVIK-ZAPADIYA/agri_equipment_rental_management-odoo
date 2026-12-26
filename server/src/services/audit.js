import { AuditLog } from '../models/index.js';
export async function audit(req, action, resource, record, session = null) {
  return AuditLog.create(
    [
      {
        actor: req.user?._id,
        action,
        resource,
        resourceId: record?._id,
        summary: `${action}: ${record?.name || record?.identifier || record?.code || resource}`,
        requestId: req.requestId,
      },
    ],
    { session },
  );
}
