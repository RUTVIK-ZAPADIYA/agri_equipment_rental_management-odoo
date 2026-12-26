import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import * as M from '../../models/index.js';
import { env } from '../../config/env.js';
import { atomic } from '../../config/db.js';
import { indiaTime, notifyHolders } from '../../services/notify.js';
import { assert } from '../../utils/errors.js';
import { workHours } from '../automation/allocationEngine.js';
import { PublicRequest } from '../automation/models.js';
import { emailFarmer } from '../automation/notificationEngine.js';
import { available } from '../automation/settings.js';
import { placeRequest } from '../bookings/service.js';
import { id, transaction } from '../operations/shared.js';
const hour = 3600000;
const digest = (token) => createHash('sha256').update(token).digest('hex');
const requestSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[\d ]{7,17}$/, 'Enter a valid phone number.'),
    village: z.string().trim().max(100).optional(),
    email: z.email().or(z.literal('')).optional(),
    service: id.optional(),
    machine: z.string().trim().max(100).optional(),
    startAt: z.iso.datetime({ offset: true }).optional(),
    notes: z.string().trim().max(800).optional(),
  })
  .strict();
/** Phone numbers are typed in many ways; the last ten digits identify a person. */
async function registered(phone) {
  const digits = phone.replace(/\D/g, '').slice(-10);
  if (digits.length < 10) return null;
  const found = await M.Farmer.find({
    phone: { $regex: digits.split('').join('\\D*') + '\\D*$' },
    deletedAt: null,
  }).limit(2);
  // Two records with one number need a person to tell them apart.
  return found.length === 1 ? found[0] : null;
}
/**
 * Every request reaches the office as an inquiry. If the number belongs to a
 * registered farmer with an email address, a private link lets that farmer
 * confirm it alone. The answer is the same either way, so the form cannot be
 * used to find out who is a customer.
 */
async function receive(req) {
  const d = requestSchema.parse(req.body);
  const recent = await PublicRequest.countDocuments({
    phone: d.phone,
    createdAt: { $gt: new Date(Date.now() - 24 * hour) },
  });
  assert(
    recent < 5,
    429,
    'We already have several requests from this number today. Please call us.',
  );
  const service = d.service
    ? await M.RentalService.findOne({
        _id: d.service,
        active: true,
        deletedAt: null,
      })
    : null;
  assert(!d.service || service, 422, 'This service is no longer offered.');
  const farmer = await registered(d.phone);
  const token = randomBytes(32).toString('base64url');
  const until = new Date(Date.now() + 48 * hour);
  await atomic(async (session) => {
    const emailed =
      service &&
      available() &&
      (await emailFarmer(farmer, 'request.link', {
        session,
        values: { service: service.name },
        facts: [
          ['Service', service.name],
          ...(d.startAt ? [['Requested time', indiaTime(d.startAt)]] : []),
        ],
        secret: '/rental-request#' + token,
        expiresAt: until,
      }));
    const [task] = await M.Task.create(
      [
        {
          kind: 'Farmer inquiry',
          title: `Website request: ${service?.name || d.machine || 'general question'}`,
          details: [
            `${d.name}, ${d.phone}`,
            d.village,
            d.email,
            d.startAt && indiaTime(d.startAt),
            d.notes,
          ]
            .filter(Boolean)
            .join(' · ')
            .slice(0, 500),
          channel: 'Website',
          farmer: farmer?._id,
        },
      ],
      { session },
    );
    await PublicRequest.create(
      [
        {
          name: d.name,
          phone: d.phone,
          village: d.village,
          machine: d.machine,
          notes: d.notes?.slice(0, 500),
          startAt: d.startAt,
          service: service?._id,
          farmer: farmer?._id,
          task: task._id,
          status: emailed ? 'Awaiting farmer' : 'Inquiry',
          ...(emailed ? { tokenHash: digest(token), tokenUntil: until } : {}),
        },
      ],
      { session },
    );
    await notifyHolders('tasks:work', 'New website request', task.title, {
      session,
      event: 'request.new',
      record: task,
      path: '/tasks',
    });
  });
  return { received: true };
}
async function open(token, session = null) {
  assert(/^[\w-]{43}$/.test(token), 410, 'This link is not valid.');
  const row = await PublicRequest.findOne({
    tokenHash: digest(token),
    tokenUntil: { $gt: new Date() },
    status: 'Awaiting farmer',
  })
    .populate('farmer service')
    .session(session);
  assert(
    row?.farmer && !row.farmer.deletedAt && row.service?.active,
    410,
    'This link has expired or was already used. Please call the office.',
  );
  return row;
}
async function preview(req) {
  const row = await open(z.string().parse(req.body.token));
  const fields = await M.Field.find({ farmer: row.farmer._id, deletedAt: null })
    .select('identifier areaAcres location')
    .lean();
  return {
    farmer: row.farmer.name,
    service: {
      name: row.service.name,
      unit: row.service.unit,
      ratePaise: row.service.currentRatePaise,
    },
    startAt: row.startAt,
    fields,
  };
}
const confirmSchema = z
  .object({
    token: z.string().length(43),
    field: id.optional(),
    startAt: z.iso.datetime({ offset: true }),
    quantity: z.number().positive().max(1000),
  })
  .strict();
/** The farmer's own confirmation is an ordinary request and joins the same queue. */
async function confirm(req) {
  const d = confirmSchema.parse(req.body);
  assert(new Date(d.startAt) > new Date(), 422, 'Choose a future time.');
  return transaction(async (session) => {
    const row = await open(d.token, session);
    const { service } = row;
    // Without a configured speed, one acre an hour is a careful estimate.
    const hours =
      service.unit === 'Day'
        ? d.quantity * 24
        : (workHours(service, d.quantity) ?? d.quantity);
    const booking = await placeRequest(
      req,
      {
        farmer: row.farmer.id,
        field: d.field,
        service: service.id,
        startAt: d.startAt,
        endAt: new Date(Date.parse(d.startAt) + hours * hour).toISOString(),
        quantity: d.quantity,
        source: 'Website',
      },
      session,
    );
    row.status = 'Booked';
    row.booking = booking._id;
    row.set('tokenHash', undefined);
    row.markModified('tokenHash');
    await row.save({ session });
    await M.Task.updateOne(
      { _id: row.task, status: 'Open' },
      {
        $set: {
          status: 'Done',
          outcome: `The farmer confirmed online: ${booking.number}`,
          completedAt: new Date(),
          booking: booking._id,
        },
      },
      { session },
    );
    return {
      number: booking.number,
      startAt: booking.startAt,
      endAt: booking.endAt,
    };
  });
}
const limited = (limit) =>
  rateLimit({
    windowMs: hour,
    limit: env.NODE_ENV === 'test' ? 1000 : limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      error: { message: 'Too many requests. Please call us instead.' },
    },
  });
const answer = (status, work) => async (req, res) =>
  res
    .status(status)
    .set('Cache-Control', 'no-store')
    .json({ success: true, data: await work(req) });
export const publicRequests = Router();
publicRequests.post('/', limited(10), answer(202, receive));
publicRequests.post('/preview', limited(60), answer(200, preview));
publicRequests.post('/confirm', limited(30), answer(201, confirm));
