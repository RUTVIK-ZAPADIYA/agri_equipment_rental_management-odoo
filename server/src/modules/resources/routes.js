import { Router } from 'express';
import { definitions } from './model.js';
import * as controller from './controller.js';
import { authenticate, authorize } from '../../middleware/security.js';
export function resourceRouter(resource) {
  const router = Router();
  router.use(authenticate);
  router.get('/', authorize(`${resource}:read`), controller.list(resource));
  if (resource !== 'users')
    router.get(
      '/:id/history',
      authorize(`${resource}:read`),
      controller.history(resource),
    );
  router.get('/:id', authorize(`${resource}:read`), controller.get(resource));
  router.post(
    '/',
    authorize(`${resource}:write`),
    controller.save(resource, false),
  );
  router.patch(
    '/:id',
    authorize(`${resource}:write`),
    controller.save(resource, true),
  );
  router.delete(
    '/:id',
    authorize(resource === 'users' ? 'users:write' : 'records:delete'),
    controller.remove(resource),
  );
  return router;
}
export const resources = Object.keys(definitions);
