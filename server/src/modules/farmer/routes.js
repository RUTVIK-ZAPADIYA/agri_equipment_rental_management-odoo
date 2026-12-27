import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import * as M from '../../models/index.js';
import { env } from '../../config/env.js';
import { atomic } from '../../config/db.js';
import { authenticate, authorize } from '../../middleware/security.js';
import { audit, difference } from '../../services/audit.js';
import { indiaTime, notifyHolders } from '../../services/notify.js';
import { assert } from '../../utils/errors.js';
import { applyChange } from '../bookings/lifecycle.js';
import { placeRequest } from '../bookings/service.js';
import { confirmOwnWork } from '../operations/jobs.js';
import { id } from '../operations/shared.js';
import * as access from './access.js';
import { FarmerAccess } from './model.js';
import * as views from './views.js';
const hour = 3600000;
export const requestSchema = z
  .object({
    service: id,
    field: id.optional(),
    startAt: z.iso.datetime({ offset: true }),
    quantity: z.number().positive().max(200),
  })
  .strict();
/** The same request as from the office or the website; it joins the same queue. */
async function requestMachine(req) {
  const d = requestSchema.parse(req.body);
  const startAt = new Date(d.startAt);
  assert(startAt > new Date(), 422, 'Choose a future time.');
  assert(
    startAt < Date.now() + 180 * 24 * hour,
    422,
    'Choose a time within the next six months.',
  );
  const booking = await atomic(async (session) => {
    // Writing first makes two requests of one farmer wait for each other.
    await FarmerAccess.updateOne(
      { farmer: req.farmer._id },
      { $set: { updatedAt: new Date() } },
      { session },
    );
    const open = await M.Booking.find({
      farmer: req.farmer._id,
      status: { $in: ['Pending', 'Confirmed'] },
      endAt: { $gt: new Date() },
    })
      .select('status service startAt')
      .session(session);
    assert(
      !open.some((b) => b.service.equals(d.service) && +b.startAt === +startAt),
      409,
      'You already asked for this machine at this time.',
    );
    assert(
      open.filter((b) => b.status === 'Pending').length < 5,
      409,
      'You already have five open requests. Please call the office.',
    );
    return placeRequest(
      req,
      {
        ...d,
        farmer: req.farmer.id,
        endAt: new Date(+startAt + d.quantity * hour).toISOString(),
        source: 'Website',
      },
      session,
    );
  });
  return views.oneBooking(req.farmer, booking._id);
}
export const cancelSchema = z
  .object({ reason: z.string().trim().max(300).optional() })
  .strict();
async function cancel(req) {
  const { reason } = cancelSchema.parse(req.body);
  const booking = id.parse(req.params.id);
  await atomic(async (session) => {
    const b = await M.Booking.findOne({
      _id: booking,
      farmer: req.farmer._id,
    }).session(session);
    assert(b, 404, 'Booking not found.');
    assert(
      views.canCancel(b),
      409,
      ['Pending', 'Confirmed'].includes(b.status)
        ? 'This booking starts soon. Please call the office to cancel it.'
        : 'This booking can no longer be cancelled.',
    );
    await applyChange(
      req,
      b,
      {
        action: 'cancel',
        reason: ['Cancelled by the farmer', reason].filter(Boolean).join(': '),
      },
      session,
    );
    await notifyHolders(
      'dispatch:write',
      'Farmer cancelled a booking',
      [b.number, req.farmer.name, indiaTime(b.startAt), reason]
        .filter(Boolean)
        .join(' · '),
      {
        session,
        // Whoever made the booking is told by the change itself.
        except: b.createdBy,
        event: 'booking.changed',
        record: b,
        path: `/bookings?find=${b.number}`,
      },
    );
  });
  return views.oneBooking(req.farmer, booking);
}
export const confirmSchema = z
  .object({ measurement: id, accepted: z.literal(true) })
  .strict();
async function confirm(req) {
  const { measurement } = confirmSchema.parse(req.body);
  const booking = id.parse(req.params.id);
  await confirmOwnWork(req, { booking, measurement });
  return views.oneBooking(req.farmer, booking);
}
export const messageSchema = z
  .object({
    text: z.string().trim().min(3, 'Write a few words.').max(400),
    booking: id.optional(),
  })
  .strict();
async function message(req) {
  const d = messageSchema.parse(req.body);
  const { farmer } = req;
  const booking =
    d.booking &&
    (await M.Booking.findOne({ _id: d.booking, farmer: farmer._id }));
  assert(!d.booking || booking, 404, 'Booking not found.');
  const recent = await M.Task.countDocuments({
    farmer: farmer._id,
    channel: 'Farmer portal',
    createdAt: { $gt: new Date(Date.now() - 24 * hour) },
  });
  assert(
    recent < 10,
    429,
    'You sent several messages today. Please call the office.',
  );
  await atomic(async (session) => {
    const [task] = await M.Task.create(
      [
        {
          kind: 'Farmer inquiry',
          title: booking
            ? `${farmer.name} about ${booking.number}`
            : `Message from ${farmer.name}`,
          details: `${farmer.phone} · ${d.text}`,
          channel: 'Farmer portal',
          farmer: farmer._id,
          booking: booking?._id,
        },
      ],
      { session },
    );
    await notifyHolders('tasks:work', 'Message from a farmer', task.title, {
      session,
      event: 'request.new',
      record: task,
      path: '/tasks',
    });
  });
  return { received: true };
}
export const languageSchema = z
  .object({ language: z.enum(['English', 'Hindi']) })
  .strict();
async function setLanguage(req) {
  const change = languageSchema.parse(req.body);
  await atomic(async (session) => {
    await M.Farmer.updateOne(
      { _id: req.farmer._id },
      { $set: change },
      { session },
    );
    await audit(
      req,
      'update',
      'farmers',
      req.farmer,
      session,
      difference(req.farmer, change),
    );
  });
  return change;
}
const limited = (limit) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: env.NODE_ENV === 'test' ? 1000 : limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      error: { message: 'Too many attempts. Try again in 15 minutes.' },
    },
  });
const send =
  (work, status = 200) =>
  async (req, res) =>
    res
      .set('Cache-Control', 'no-store')
      .status(status)
      .json({ success: true, data: await work(req, res) });
/** Everything a farmer can do. Every query is limited to the signed-in farmer. */
export const farmerPortal = Router();
farmerPortal.post('/auth/code', limited(10), send(access.requestCode, 202));
farmerPortal.post('/auth/verify', limited(40), send(access.verifyCode));
farmerPortal.post('/auth/link', limited(40), send(access.openLink));
farmerPortal.use(access.authenticateFarmer);
farmerPortal.post('/auth/logout', send(access.signOut));
farmerPortal.get('/me', send(views.me));
farmerPortal.patch('/me', send(setLanguage));
farmerPortal.get('/home', send(views.home));
farmerPortal.get('/services', send(views.services));
farmerPortal.get('/bookings', send(views.bookings));
farmerPortal.post('/bookings', send(requestMachine, 201));
farmerPortal.get(
  '/bookings/:id',
  send((req) => views.oneBooking(req.farmer, id.parse(req.params.id))),
);
farmerPortal.post('/bookings/:id/cancel', send(cancel));
farmerPortal.post('/bookings/:id/confirm-work', send(confirm));
farmerPortal.get('/bills', send(views.bills));
farmerPortal.post('/messages', send(message, 201));
/** The office opens, checks and ends a farmer's access. */
export const farmerAccess = Router();
farmerAccess
  .route('/:id/portal-access')
  .all(authenticate, authorize('farmers:write'))
  .get(send(access.accessState))
  .post(send(access.createLink, 201))
  .delete(send(access.revokeAccess));
