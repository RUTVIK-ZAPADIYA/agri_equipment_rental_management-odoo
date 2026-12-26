import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/security.js';
import { id, permissionsSchema } from '../../validators/resources.js';
import { activity, savePermissions } from './service.js';
/** Account actions beyond plain record editing, which modules/resources handles. */
export const userRouter = Router();
userRouter.put(
  '/:id/permissions',
  authenticate,
  authorize('users:permissions'),
  async (req, res) =>
    res.json({
      success: true,
      data: await savePermissions(
        req,
        id.parse(req.params.id),
        permissionsSchema.parse(req.body),
      ),
    }),
);
userRouter.get(
  '/:id/activity',
  authenticate,
  // Shows what a person did, payments included, so it needs the audit permission.
  authorize('audit:read'),
  async (req, res) =>
    res.json({ success: true, data: await activity(id.parse(req.params.id)) }),
);
