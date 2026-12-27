import { Router } from 'express';
import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { allows } from '../../config/permissions.js';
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
import { maintenanceCommands, repairScope, dueScope } from './maintenance.js';
import { taskCommands, taskScope } from './tasks.js';
import { accountsCommands, Attendance, summary } from './accounts.js';
import { automationCommands } from '../automation/commands.js';
import { automationViews } from '../automation/routes.js';
export const commands = {
  ...accountsCommands,
  ...maintenanceCommands,
  ...stockCommands,
  ...toolsCommands,
  ...scheduleCommands,
  ...jobCommands,
  ...billingCommands,
  ...taskCommands,
  ...automationCommands,
};
export const views = {
  ...automationViews,
  tasks: {
    model: M.Task,
    permission: 'tasks:work',
    scope: taskScope,
    search: ['title', 'details'],
    sort: { status: -1, dueAt: 1, _id: -1 },
    populate: [
      ['farmer', 'name phone'],
      ['booking', 'number'],
      ['invoice', 'number status'],
      ['assignee', 'name'],
      ['createdBy', 'name'],
      ['notes.by', 'name'],
    ],
  },
  auditLog: {
    model: M.AuditLog,
    permission: 'audit:read',
    search: ['action', 'summary', 'resource'],
    populate: [['actor', 'name']],
  },
  partRequests: {
    model: M.PartRequest,
    permission: 'parts:request',
    scope: async (req) =>
      allows(req.user, 'stock:write') ? {} : { requestedBy: req.user._id },
    populate: [
      ['part', 'name sku stock'],
      ['equipment', 'name code'],
      ['maintenance', 'description'],
      ['requestedBy', 'name'],
    ],
  },
  // Availability only: what parts cost is for the people who buy them.
  partsAvailable: {
    model: M.SparePart,
    permission: 'parts:read',
    filter: { deletedAt: null },
    select: 'sku name stock reorderLevel',
    search: ['sku', 'name'],
  },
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
    scope: repairScope,
    populate: [
      ['equipment', 'name code engineHours currentLocation status'],
      ['mechanic', 'name'],
      ['reportedBy', 'name'],
      ['approvedBy', 'name'],
      ['activity.by', 'name'],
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
      ['progress.recordedBy', 'name'],
      ['verifiedBy', 'name'],
    ],
    // What was measured and who confirmed it belong to the same story.
    extend: async (jobs) => {
      const measured = await M.JobMeasurement.find({
        job: { $in: jobs.map((j) => j._id) },
      })
        .select('job quantity unit confirmedAt confirmedByName')
        .lean();
      const byJob = new Map(measured.map((m) => [String(m.job), m]));
      return jobs.map((j) => ({ ...j.toJSON(), measured: byJob.get(j.id) }));
    },
  },
  employees: {
    model: M.Employee,
    permission: 'dispatch:write',
    filter: { deletedAt: null },
    search: ['name', 'phone'],
    hide: (user) => !allows(user, 'accounts:write') && '-hourlyRatePaise',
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
      ['booking', 'number startAt'],
      ['employee', 'name'],
    ],
  },
};
export const operations = Router();
import { photoUpload, storePhoto } from '../../services/photos.js';
import { id } from './shared.js';
import { assert } from '../../utils/errors.js';
import { reports } from './reports.js';
import { emailInvoice, emailReminder } from '../billing/email.js';
import { billPath } from '../billing/bill.js';
import { invoicePdf } from '../billing/pdf.js';
import { sendPdf } from '../billing/routes.js';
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
operations.post('/emailInvoice', authorize('billing:write'), async (req, res) =>
  res.json({ success: true, data: await emailInvoice(req) }),
);
operations.get(
  '/invoices/:id/pdf',
  authorize('billing:write'),
  async (req, res) => sendPdf(res, await invoicePdf(id.parse(req.params.id))),
);
/** The private page where the farmer sees, downloads and pays this bill. */
operations.get(
  '/invoices/:id/link',
  authorize('billing:write'),
  async (req, res) => {
    const invoice = await M.Invoice.findOne({
      _id: id.parse(req.params.id),
      status: { $ne: 'Draft' },
    });
    assert(invoice, 404, 'Invoice not found.');
    res
      .set('Cache-Control', 'no-store')
      .json({ success: true, data: { path: billPath(invoice) } });
  },
);
operations.get('/reports', authorize('reports:read'), async (req, res) =>
  res.json({
    success: true,
    data: await reports(req.query, allows(req.user, 'accounts:write')),
  }),
);
operations.get('/summary', authorize('accounts:write'), async (_req, res) =>
  res.json({ success: true, data: await summary() }),
);
const operationId = z.uuid('Invalid submission ID.');
function operationKey(req) {
  const key = req.get('X-Operation-Id');
  return key ? operationId.parse(key) : null;
}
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
/**
 * Job photographs may arrive long after they were taken, and more than once.
 * The operation ID names the stored image and is remembered on the job.
 */
operations.post(
  '/jobs/:id/photos',
  authorize('jobs:work'),
  photoUpload,
  async (req, res) => {
    const key = operationKey(req);
    const mine = { _id: id.parse(req.params.id), ...(await jobScope(req)) };
    const stored = key && (await M.Job.findOne({ ...mine, photoKeys: key }));
    if (stored)
      return res.json({ success: true, data: stored, replayed: true });
    const filter = {
      ...mine,
      status: {
        $in: [
          'In Progress',
          'Awaiting confirmation',
          'Awaiting verification',
          'Returned',
        ],
      },
      'photos.11': { $exists: false },
    };
    assert(
      await M.Job.exists(filter),
      409,
      'Record is closed, unavailable or has reached its photo limit.',
    );
    const url = await storePhoto(req.file, 'agri-jobs', key);
    const row = await M.Job.findOneAndUpdate(
      { ...filter, ...(key ? { photoKeys: { $ne: key } } : {}) },
      { $push: { photos: url, ...(key ? { photoKeys: key } : {}) } },
      { returnDocument: 'after' },
    );
    const saved =
      row || (key && (await M.Job.findOne({ ...mine, photoKeys: key })));
    assert(saved, 409, 'Record changed. Reload before uploading.');
    if (row) await audit(req, 'add photograph', 'jobs', row);
    res.json({ success: true, data: saved });
  },
);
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
    const key = operationKey(req);
    const digest =
      key && createHash('sha256').update(JSON.stringify(input)).digest('hex');
    let replayed = false;
    const result = await transaction(async (s) => {
      replayed = false;
      req.change = undefined;
      const prior = key && (await M.SyncOperation.findOne({ key }).session(s));
      if (prior) {
        assert(
          prior.user.equals(req.user._id) &&
            prior.command === name &&
            prior.digest === digest,
          409,
          'This submission ID was already used for a different entry.',
        );
        replayed = true;
        return mongoose
          .model(prior.resultModel)
          .findById(prior.resultId)
          .session(s);
      }
      const row = await spec.run(input, s, req);
      const { modelName } = row.constructor;
      await audit(req, name, modelName, row, s, req.change);
      // Stored in the same transaction, so the entry and its receipt cannot part ways.
      if (key)
        await M.SyncOperation.create(
          [
            {
              key,
              user: req.user._id,
              command: name,
              digest,
              resultModel: modelName,
              resultId: row._id,
              purgeAt: new Date(Date.now() + 90 * 86400000),
            },
          ],
          { session: s },
        );
      return row;
    });
    res.status(replayed ? 200 : 201).json({
      success: true,
      data: result,
      ...(replayed ? { replayed } : {}),
    });
  });
for (const [name, view] of Object.entries(views))
  operations.get('/' + name, authorize(view.permission), async (req, res) => {
    const { page, limit, search, status, active, jobTitle, unlinked } =
      listSchema.parse(req.query);
    const filter = {
      ...view.filter,
      ...(view.scope ? await view.scope(req) : {}),
    };
    if (status && view.model.schema.path('status')) filter.status = status;
    if (name === 'employees') {
      if (active) filter.active = active === 'true';
      if (jobTitle) filter.jobTitle = jobTitle;
      if (unlinked) filter.user = null;
    }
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
    const fields = view.select || view.hide?.(req.user);
    if (fields) query.select(fields);
    for (const [path, select] of view.populate || [])
      query.populate(path, select);
    const [items, total] = await Promise.all([
      query
        .sort(view.sort || { createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      view.model.countDocuments(filter),
    ]);
    res.json({
      success: true,
      data: {
        items: view.extend ? await view.extend(items) : items,
        pagination: {
          page,
          limit,
          total,
          pages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  });
