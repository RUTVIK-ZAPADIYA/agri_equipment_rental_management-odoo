import * as service from './service.js';
import { id, listSchema, parseResource } from '../../validators/resources.js';
import { definitions } from './model.js';
export const list = (resource) => async (req, res) =>
  res.json({
    success: true,
    data: await service.list(resource, listSchema.parse(req.query)),
  });
export const get = (resource) => async (req, res) => {
  const record = await service.get(resource, id.parse(req.params.id));
  await record.populate(definitions[resource].populate);
  res.json({ success: true, data: record });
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
    data: await service.history(
      resource,
      id.parse(req.params.id),
      req.user.role,
    ),
  });
