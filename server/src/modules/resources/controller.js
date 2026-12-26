import * as service from './service.js';
import { id, listSchema, parseResource } from '../../validators/resources.js';
import { definitions } from './model.js';
import { allows } from '../../config/permissions.js';
import { accountDetails } from '../users/service.js';
/** What the business paid for a machine is not everyone's concern. */
function visible(resource, record, user) {
  if (
    resource === 'equipment' &&
    !allows(user, 'accounts:write') &&
    !allows(user, 'equipment:write')
  )
    delete record.purchaseCostPaise;
  return record;
}
export const list = (resource) => async (req, res) => {
  const data = await service.list(resource, listSchema.parse(req.query));
  for (const item of data.items) visible(resource, item, req.user);
  res.json({ success: true, data });
};
export const get = (resource) => async (req, res) => {
  const record = await service.get(resource, id.parse(req.params.id));
  await record.populate(definitions[resource].populate);
  const data = record.toJSON();
  if (resource === 'users') await accountDetails([data]);
  res.json({ success: true, data: visible(resource, data, req.user) });
};
export const save = (resource, update) => async (req, res) => {
  const record = await service.save(
    resource,
    parseResource(resource, req.body, update),
    update ? id.parse(req.params.id) : null,
    req,
  );
  res.status(update ? 200 : 201).json({ success: true, data: record });
};
export const remove = (resource) => async (req, res) => {
  await service.remove(resource, id.parse(req.params.id), req);
  res.json({ success: true, data: null });
};
export const history = (resource) => async (req, res) =>
  res.json({
    success: true,
    data: await service.history(resource, id.parse(req.params.id), req.user),
  });
