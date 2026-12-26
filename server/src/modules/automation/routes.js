import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import * as M from '../../models/index.js';
import { authenticate, authorize } from '../../middleware/security.js';
import { audit, difference } from '../../services/audit.js';
import { ApiError, assert } from '../../utils/errors.js';
import { id } from '../operations/shared.js';
import { queueOrder } from './allocationEngine.js';
import { emit } from './eventDispatcher.js';
import { messages } from './messages.js';
import {
  AutomationEvent,
  AutomationRun,
  AutomationSettings,
  Delivery,
  Disruption,
  RescheduleProposal,
} from './models.js';
import {
  active,
  available,
  defaults,
  getSettings,
  settingsSchema,
} from './settings.js';
import { stream } from './stream.js';
export const automation = Router();
automation.use(authenticate);
const ok = (load) => async (req, res) =>
  res
    .set('Cache-Control', 'no-store')
    .json({ success: true, data: await load(req) });
automation.get('/stream', stream);
const open = {
  status: { $in: ['Pending', 'Confirmed'] },
  allocated: { $ne: true },
};
const rows = (query) =>
  query
    .select(
      'number farmer service field startAt endAt status quantity rateUnit requestedAt estimatedHours queue',
    )
    .populate('farmer', 'name phone')
    .populate('service', 'name')
    .populate('field', 'identifier')
    .lean();
/** The waiting line in the order it is served, and what people have to decide. */
automation.get(
  '/queue',
  authorize('bookings:read'),
  ok(async () => {
    const order = await queueOrder();
    const first = order.slice(0, 100);
    const [waiting, attention] = await Promise.all([
      rows(M.Booking.find({ _id: { $in: first.map((b) => b._id) } })),
      rows(
        M.Booking.find({ ...open, 'queue.state': 'Attention' })
          .sort({ requestedAt: 1 })
          .limit(100),
      ),
    ]);
    const byId = new Map(waiting.map((b) => [String(b._id), b]));
    return {
      total: order.length,
      waiting: first
        .map((b, i) => ({ ...byId.get(String(b._id)), position: i + 1 }))
        .filter((b) => b.number),
      attention,
    };
  }),
);
automation.get(
  '/overview',
  authorize('automation:read'),
  ok(async () => {
    const since = new Date(Date.now() - 86400000);
    const settings = await getSettings();
    const count = async (model, field) =>
      Object.fromEntries(
        (
          await model.aggregate([
            { $match: { createdAt: { $gte: since } } },
            { $group: { _id: '$' + field, count: { $sum: 1 } } },
          ])
        ).map((g) => [g._id, g.count]),
      );
    const [runs, deliveries, queue, attention, failed, proposals, disruptions] =
      await Promise.all([
        count(AutomationRun, 'status'),
        count(Delivery, 'status'),
        queueOrder(),
        M.Booking.countDocuments({ ...open, 'queue.state': 'Attention' }),
        Promise.all([
          AutomationEvent.countDocuments({ status: 'Failed' }),
          Delivery.countDocuments({ status: 'Failed' }),
        ]),
        RescheduleProposal.countDocuments({ status: 'Open' }),
        Disruption.countDocuments({
          status: 'Active',
          endAt: { $gt: new Date() },
        }),
      ]);
    return {
      available: available(),
      active: active(settings),
      autoConfirm: settings.confirmation.auto,
      runs,
      deliveries,
      waiting: queue.length,
      attention,
      failedEvents: failed[0],
      failedDeliveries: failed[1],
      proposals,
      disruptions,
    };
  }),
);
/** What automation did with one booking. No prices, no email addresses. */
automation.get(
  '/bookings/:id',
  authorize('bookings:read'),
  ok(async (req) => {
    const _id = id.parse(req.params.id);
    const booking = await M.Booking.findById(_id)
      .select('queue status allocated requestedAt')
      .lean();
    assert(booking, 404, 'Booking not found.');
    const about = { 'entity.id': new mongoose.Types.ObjectId(_id) };
    const [order, runs, messagesSent, duty] = await Promise.all([
      ['Queued', 'Waiting'].includes(booking.queue?.state) ? queueOrder() : [],
      AutomationRun.find(about)
        .select('-entity -before -after')
        .populate('actor', 'name')
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      Delivery.find(about)
        .select(
          'event recipient.name recipient.role status sentAt createdAt error',
        )
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
      M.OperatorAssignment.find({ booking: _id })
        .select(
          'number duty employee acknowledgedAt enRouteAt reason createdAt',
        )
        .populate('employee', 'name')
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
    ]);
    return {
      queue: booking.queue,
      requestedAt: booking.requestedAt,
      position: order.findIndex((b) => String(b._id) === _id) + 1 || null,
      runs,
      duties: duty,
      deliveries: messagesSent.map((d) => ({
        ...d,
        label: messages[d.event]?.label || d.event,
      })),
    };
  }),
);
automation.get(
  '/settings',
  authorize('automation:read'),
  ok(async () => {
    const row = await AutomationSettings.findOne({ key: 'automation' })
      .populate('updatedBy', 'name')
      .lean();
    return {
      values: await getSettings(),
      defaults,
      version: row?.version || 0,
      updatedAt: row?.updatedAt,
      updatedBy: row?.updatedBy?.name,
      available: available(),
      messages: Object.entries(messages).map(([event, m]) => ({
        event,
        label: m.label,
        audience: m.audience,
        farmer: m.audience === 'Farmer',
        inAppOnly: Boolean(m.inAppOnly),
        English: m.English,
        Hindi: typeof m.Hindi === 'object' ? m.Hindi : undefined,
      })),
    };
  }),
);
automation.put(
  '/settings',
  authorize('automation:manage'),
  ok(async (req) => {
    assert(
      available(),
      503,
      'Automation needs a MongoDB replica set. See the deployment guide.',
    );
    const { version, values } = z
      .object({ version: z.number().int().min(0), values: settingsSchema })
      .strict()
      .parse(req.body);
    return mongoose.connection.transaction(async (session) => {
      const old = await getSettings(session);
      let row = await AutomationSettings.findOne({ key: 'automation' }).session(
        session,
      );
      assert(
        version === (row?.version || 0),
        409,
        'Someone else changed these settings. Reload and try again.',
      );
      row ||= new AutomationSettings({ version: 0 });
      row.values = values;
      row.markModified('values');
      row.version += 1;
      row.updatedBy = req.user._id;
      await row.save({ session });
      await audit(
        req,
        'update',
        'automation settings',
        row,
        session,
        difference(old, values),
      );
      await emit('settings.changed', row, { session, actor: req.user._id });
      return { version: row.version, values };
    });
  }),
);
/** Puts a failed step or message back in line. Nothing is ever sent twice. */
for (const [name, model] of [
  ['events', AutomationEvent],
  ['deliveries', Delivery],
])
  automation.post(
    `/${name}/:id/retry`,
    authorize('automation:retry'),
    ok(async (req) => {
      const row = await model.findOneAndUpdate(
        {
          _id: id.parse(req.params.id),
          status: {
            $in: ['Failed', ...(name === 'events' ? [] : ['Expired'])],
          },
        },
        {
          $set: {
            status: 'Queued',
            attempts: 0,
            nextAt: new Date(),
            ...(name === 'deliveries'
              ? {
                  retriedBy: req.user._id,
                  expiresAt: new Date(Date.now() + 3 * 86400000),
                }
              : {}),
          },
        },
        { returnDocument: 'after' },
      );
      if (!row) throw new ApiError(409, 'Only failed entries can be retried.');
      await audit(req, 'retry', `automation ${name}`, row);
      return row;
    }),
  );
/** Lists for the automation pages; the shared list endpoint serves them. */
export const automationViews = {
  automationRuns: {
    model: AutomationRun,
    permission: 'automation:read',
    search: ['number', 'entity.label', 'decision', 'workflow'],
    populate: [['actor', 'name']],
  },
  automationEvents: {
    model: AutomationEvent,
    permission: 'automation:read',
    search: ['type', 'entity.label'],
    populate: [['actor', 'name']],
  },
  deliveries: {
    model: Delivery,
    permission: 'automation:read',
    search: ['number', 'subject', 'recipient.name', 'entity.label'],
    // Amounts in a farmer's bill are not part of the delivery log.
    select: '-payload',
  },
  proposals: {
    model: RescheduleProposal,
    permission: 'dispatch:write',
    populate: [
      ['booking', 'number startAt'],
      ['machines', 'name code'],
      ['employee', 'name'],
      ['decidedBy', 'name'],
    ],
  },
  disruptions: {
    model: Disruption,
    permission: 'dispatch:write',
    populate: [
      ['employee', 'name'],
      ['village', 'name'],
      ['recordedBy', 'name'],
    ],
  },
};
