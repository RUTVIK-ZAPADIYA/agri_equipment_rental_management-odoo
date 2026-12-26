import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/security.js';
import { audit } from '../../services/audit.js';
import { scheduleCommands } from './scheduling.js';
import { transaction } from './shared.js';
import * as M from '../../models/index.js';
import { listSchema } from '../../validators/resources.js';
import { jobCommands, jobScope, issueConfirmation } from './jobs.js';
import { billingCommands } from './billing.js';
import { toolsCommands } from './tools.js';
import { stockCommands } from './stock.js';
import { maintenanceCommands, mechanicScope, dueScope } from './maintenance.js';
import { accountsCommands, Attendance, summary } from './accounts.js';
export const commands = {
  ...accountsCommands,
  ...maintenanceCommands,
  ...stockCommands,
  ...toolsCommands,
  ...scheduleCommands,
  ...jobCommands,
  ...billingCommands,
};
export const views = {
  attendanceLog: {
    model: Attendance,
    permission: 'accounts:write',
    populate: [['employee', 'name']],
  },
  expenses: {
    model: M.Expense,
    permission: 'accounts:write',
    populate: [
      ['employee', 'name'],
      ['equipment', 'name'],
    ],
  },

  repairs: {
    model: M.MaintenanceRecord,
    permission: 'maintenance:work',
    scope: mechanicScope,
    populate: [
      ['equipment', 'name engineHours'],
      ['mechanic', 'name'],
    ],
  },
  serviceDue: {
    model: M.MaintenanceRecord,
    permission: 'maintenance:work',
    scope: dueScope,
    populate: [
      ['equipment', 'name engineHours'],
      ['mechanic', 'name'],
    ],
  },

  parts: {
    model: M.SparePart,
    permission: 'stock:write',
    filter: { deletedAt: null },
    search: ['sku', 'name'],
  },
  lowStock: {
    model: M.SparePart,
    permission: 'stock:write',
    filter: { deletedAt: null, $expr: { $lte: ['$stock', '$reorderLevel'] } },
  },
  movements: {
    model: M.InventoryTransaction,
    permission: 'stock:write',
    populate: [
      ['part', 'name sku'],
      ['equipment', 'name'],
    ],
  },
  fuelLog: {
    model: M.FuelRecord,
    permission: 'stock:write',
    populate: [
      ['employee', 'name'],
      ['equipment', 'name'],
      ['job', 'startedAt'],
    ],
  },

  deposits: {
    model: M.Deposit,
    permission: 'billing:write',
    populate: [
      ['booking', 'number'],
      ['farmer', 'name'],
      ['equipment', 'name'],
    ],
  },

  invoices: {
    model: M.Invoice,
    permission: 'billing:write',
    search: ['number'],
    populate: [
      ['farmer', 'name'],
      ['booking', 'number'],
    ],
  },
  payments: {
    model: M.Payment,
    permission: 'billing:write',
    populate: [
      ['farmer', 'name'],
      ['invoice', 'number'],
    ],
  },
  measurements: {
    model: M.JobMeasurement,
    permission: 'dispatch:write',
    populate: [
      ['job', 'equipment startedAt'],
      ['recordedBy', 'name'],
    ],
  },
  jobs: {
    model: M.Job,
    permission: 'jobs:work',
    scope: jobScope,
    populate: [
      ['booking', 'number startAt endAt'],
      ['equipment', 'name'],
      ['employee', 'name'],
    ],
  },
  employees: {
    model: M.Employee,
    permission: 'dispatch:write',
    filter: { deletedAt: null },
    search: ['name', 'phone'],
    populate: [['user', 'name']],
  },
  allocations: {
    model: M.MachineAssignment,
    permission: 'dispatch:write',
    populate: [
      ['booking', 'number'],
      ['equipment', 'name code'],
    ],
  },
  operators: {
    model: M.OperatorAssignment,
    permission: 'dispatch:write',
    populate: [
      ['booking', 'number'],
      ['employee', 'name'],
    ],
  },
};
export const operations = Router();
import { photoUpload, storePhoto } from '../../services/photos.js';
import { id } from './shared.js';
import { assert } from '../../utils/errors.js';
import { reports } from './reports.js';
import { emailReminder } from './reminders.js';
import { availability } from './availability.js';
operations.use(authenticate);
operations.get('/available', authorize('dispatch:write'), async (req, res) =>
  res.json({ success: true, data: await availability(req.query) }),
);
operations.post(
  '/emailReminder',
  authorize('billing:write'),
  async (req, res) =>
    res.json({ success: true, data: await emailReminder(req) }),
);
operations.get('/reports', authorize('accounts:write'), async (req, res) =>
  res.json({ success: true, data: await reports(req.query) }),
);
operations.get('/summary', authorize('accounts:write'), async (_req, res) =>
  res.json({ success: true, data: await summary() }),
);
function photos(resource, model, permission, eligible) {
  operations.post(
    '/' + resource + '/:id/photos',
    authorize(permission),
    photoUpload,
    async (req, res) => {
      const filter = {
        _id: id.parse(req.params.id),
        ...(await eligible(req)),
        'photos.11': { $exists: false },
      };
      assert(
        await model.exists(filter),
        409,
        'Record is closed, unavailable or has reached its photo limit.',
      );
      const url = await storePhoto(req.file, 'agri-' + resource);
      const row = await model.findOneAndUpdate(
        filter,
        { $push: { photos: url } },
        { returnDocument: 'after' },
      );
      assert(row, 409, 'Record changed. Reload before uploading.');
      await audit(req, 'add photograph', resource, row);
      res.json({ success: true, data: row });
    },
  );
}
photos('deposits', M.Deposit, 'billing:write', () => ({ status: 'Held' }));
photos('jobs', M.Job, 'jobs:work', async (req) => ({
  ...(await jobScope(req)),
  status: 'In Progress',
}));
operations.post(
  '/jobs/:id/confirmation-link',
  authorize('jobs:work'),
  async (req, res) =>
    res
      .set('Cache-Control', 'no-store')
      .json({ success: true, data: await issueConfirmation(req) }),
);
for (const [name, spec] of Object.entries(commands))
  operations.post('/' + name, authorize(spec.permission), async (req, res) => {
    const input = spec.schema.parse(req.body);
    const result = await transaction(async (s) => {
      const row = await spec.run(input, s, req);
      await audit(req, name, row.constructor.modelName, row, s);
      return row;
    });
    res.status(201).json({ success: true, data: result });
  });
for (const [name, view] of Object.entries(views))
  operations.get('/' + name, authorize(view.permission), async (req, res) => {
    const { page, limit, search } = listSchema.parse(req.query);
    const filter = {
      ...view.filter,
      ...(view.scope ? await view.scope(req) : {}),
    };
    if (search && name === 'jobs')
      filter.booking = {
        $in: await M.Booking.distinct('_id', {
          number: {
            $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
            $options: 'i',
          },
        }),
      };
    if (search && view.search?.length)
      filter.$or = view.search.map((key) => ({
        [key]: {
          $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
          $options: 'i',
        },
      }));
    const query = view.model.find(filter);
    for (const [path, select] of view.populate || [])
      query.populate(path, select);
    const [items, total] = await Promise.all([
      query
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      view.model.countDocuments(filter),
    ]);
    res.json({
      success: true,
      data: {
        items,
        pagination: {
          page,
          limit,
          total,
          pages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  });
