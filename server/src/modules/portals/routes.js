import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/security.js';
import { ApiError } from '../../utils/errors.js';
import { managerDashboard } from './manager.js';
import { staffDashboard } from './staff.js';
import { operatorWork } from './operator.js';
import { engineHours, mechanicDashboard } from './mechanic.js';
/** A portal belongs to one role. The Owner may read any of them. */
const only = (role) => (req, _res, next) =>
  ['Owner', role].includes(req.user.role)
    ? next()
    : next(new ApiError(403, `This area is for the ${role} role.`));
const send = (load) => async (req, res) =>
  res
    .set('Cache-Control', 'no-store')
    .json({ success: true, data: await load(req) });
export const portals = Router();
portals.use(authenticate);
portals.get('/manager', only('Manager'), send(managerDashboard));
portals.get('/staff', only('Staff'), send(staffDashboard));
portals.get(
  '/operator',
  only('Operator'),
  authorize('jobs:work'),
  send(operatorWork),
);
portals.get(
  '/mechanic',
  only('Mechanic'),
  authorize('maintenance:work'),
  send(mechanicDashboard),
);
portals.get(
  '/engine-hours',
  authorize('maintenance:work'),
  authorize('equipment:read'),
  send(engineHours),
);
