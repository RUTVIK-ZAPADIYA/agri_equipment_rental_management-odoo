import { Router } from 'express';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import { authRouter } from '../modules/auth/controller.js';
import { resources, resourceRouter } from '../modules/resources/routes.js';
import { dashboard } from '../modules/dashboard/service.js';
import { authenticate, authorize } from '../middleware/security.js';
import {
  EquipmentCategory,
  Equipment,
  Booking,
  Job,
  Notification,
} from '../models/index.js';
import { id, listSchema } from '../validators/resources.js';
import { assert, ApiError } from '../utils/errors.js';
import { audit } from '../services/audit.js';
import { createBooking } from '../modules/bookings/service.js';
import { changeBooking } from '../modules/bookings/lifecycle.js';
import { z } from 'zod';
import { userRouter } from '../modules/users/routes.js';
import { profileRouter } from '../modules/users/profile.js';
import { businessRouter, publicBills } from '../modules/billing/routes.js';
import { attention } from '../modules/portals/attention.js';
import { portals } from '../modules/portals/routes.js';
import { siteCatalog } from '../modules/public/service.js';
import { publicRequests } from '../modules/public/requests.js';
import { farmerAccess, farmerPortal } from '../modules/farmer/routes.js';
import { operations } from '../modules/operations/routes.js';
import { automation } from '../modules/automation/routes.js';
import { pushKey, saveDevice } from '../modules/automation/push.js';
export const api = Router();
import { preview, confirmMeasurement } from '../modules/operations/jobs.js';
api.post('/field-confirmation/preview', async (req, res) =>
  res.set('Cache-Control', 'no-store').json({
    success: true,
    data: await preview(z.string().parse(req.body.token)),
  }),
);
api.post('/field-confirmation/confirm', async (req, res) =>
  res
    .set('Cache-Control', 'no-store')
    .json({ success: true, data: await confirmMeasurement(req) }),
);
api.get('/public/catalog', async (_req, res) =>
  res
    .set('Cache-Control', 'public, max-age=60')
    .json({ success: true, data: await siteCatalog() }),
);
api.use('/public/requests', publicRequests);
api.use('/farmer', farmerPortal);
api.use('/farmers', farmerAccess);
api.use('/operations', operations);
api.use('/automation', automation);
api.use('/auth', authRouter);
api.use('/portal', portals);
api.use('/users', profileRouter, userRouter);
api.use('/public/bills', publicBills);
api.use('/business', businessRouter);
for (const resource of resources)
  api.use(`/${resource}`, resourceRouter(resource));
api.get(
  '/dashboard',
  authenticate,
  authorize('dashboard:read'),
  async (_req, res) => res.json({ success: true, data: await dashboard() }),
);
api.get(
  '/equipment-categories',
  authenticate,
  authorize('equipment:read'),
  async (_req, res) =>
    res.json({
      success: true,
      data: await EquipmentCategory.find().sort({ name: 1 }),
    }),
);
api.get(
  '/bookings',
  authenticate,
  authorize('bookings:read'),
  async (req, res) => {
    const {
      page,
      limit,
      search,
      farmer,
      status,
      season,
      from,
      to,
      queue,
      checkout,
      work,
    } = listSchema
      .extend({
        queue: z.literal('true').optional(),
        // Confirmed tool hires, whether or not a tool was reserved already.
        checkout: z.literal('true').optional(),
        // Bookings by the state of their field work.
        work: z.string().max(40).optional(),
        season: z.string().max(100).optional(),
        from: z.iso.datetime().optional(),
        to: z.iso.datetime().optional(),
      })
      .parse(req.query);
    const filter = farmer ? { farmer } : {};
    if (status) filter.status = status;
    if (season) filter.season = season;
    if (search)
      filter.number = {
        $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        $options: 'i',
      };
    if (checkout)
      Object.assign(filter, { status: 'Confirmed', toolHire: true });
    if (work)
      filter._id = { $in: await Job.distinct('booking', { status: work }) };
    if (queue) {
      filter.status = 'Confirmed';
      filter.allocated = { $ne: true };
      filter.endAt = { $gt: new Date() };
    }
    if (from)
      filter.endAt = {
        $gt: new Date(
          Math.max(Date.parse(from), queue ? Date.now() : -Infinity),
        ),
      };
    if (to) filter.startAt = { $lt: new Date(to) };
    const [items, total] = await Promise.all([
      Booking.find(filter)
        .populate({
          path: 'farmer',
          select: 'name village',
          populate: { path: 'village', select: 'name' },
        })
        .populate('service', 'name')
        .populate('field', 'identifier location')
        .sort(
          queue
            ? { priority: 1, startAt: 1, _id: 1 }
            : // Work still to come is read forwards; the whole history, newest first.
              {
                startAt: status || work || from || to ? 1 : -1,
                priority: 1,
                _id: 1,
              },
        )
        .skip((page - 1) * limit)
        .limit(limit),
      Booking.countDocuments(filter),
    ]);
    // The field work of a booking is shown with it, so its state comes along.
    const jobs = new Map(
      (
        await Job.find({
          booking: { $in: items.map((b) => b._id) },
          status: { $ne: 'Cancelled' },
        })
          .select('booking status')
          .lean()
      ).map((j) => [String(j.booking), j.status]),
    );
    res.json({
      success: true,
      data: {
        items: items.map((b) => ({ ...b.toJSON(), work: jobs.get(b.id) })),
        pagination: {
          page,
          limit,
          total,
          pages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  },
);
api.post(
  '/bookings',
  authenticate,
  authorize('bookings:write'),
  async (req, res) =>
    res.status(201).json({ success: true, data: await createBooking(req) }),
);
api.post(
  '/bookings/:id/transition',
  authenticate,
  // The exact permission depends on the action; see bookings/lifecycle.js.
  authorize('bookings:read'),
  async (req, res) =>
    res.json({ success: true, data: await changeBooking(req) }),
);
api.get('/attention', authenticate, async (req, res) =>
  res
    .set('Cache-Control', 'no-store')
    .json({ success: true, data: await attention(req) }),
);
api.get('/notifications', authenticate, async (req, res) =>
  res.json({
    success: true,
    data: await Notification.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(30),
  }),
);
api.post('/notifications/read-all', authenticate, async (req, res) => {
  const { modifiedCount } = await Notification.updateMany(
    { user: req.user._id, readAt: null },
    { $set: { readAt: new Date() } },
  );
  res.json({ success: true, data: { read: modifiedCount } });
});
api.patch('/notifications/:id/read', authenticate, async (req, res) => {
  const record = await Notification.findOneAndUpdate(
    { _id: id.parse(req.params.id), user: req.user._id },
    { $set: { readAt: new Date() } },
    { returnDocument: 'after' },
  );
  assert(record, 404, 'Notification not found.');
  res.json({ success: true, data: record });
});
api.get('/push/key', authenticate, (_req, res) =>
  res.json({ success: true, data: { publicKey: pushKey() } }),
);
api.post(
  '/push/devices',
  authenticate,
  authorize('jobs:work'),
  async (req, res) =>
    res.status(201).json({ success: true, data: await saveDevice(req) }),
);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) =>
    cb(
      ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)
        ? null
        : new ApiError(422, 'Use a JPEG, PNG, or WebP image.'),
      true,
    ),
});
api.post(
  '/equipment/:id/image',
  authenticate,
  authorize('equipment:write'),
  upload.single('image'),
  async (req, res) => {
    assert(req.file, 422, 'An image is required.');
    const file = req.file.buffer;
    const validSignature =
      (file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff) ||
      file
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
      (file.toString('ascii', 0, 4) === 'RIFF' &&
        file.toString('ascii', 8, 12) === 'WEBP');
    assert(validSignature, 422, 'The file contents are not a supported image.');
    const equipment = await Equipment.findOne({
      _id: id.parse(req.params.id),
      deletedAt: null,
    });
    assert(equipment, 404, 'Equipment not found.');
    assert(
      process.env.CLOUDINARY_CLOUD_NAME &&
        process.env.CLOUDINARY_API_KEY &&
        process.env.CLOUDINARY_API_SECRET,
      503,
      'Image storage is not configured.',
    );
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: 'agri-equipment',
          public_id: equipment.id,
          overwrite: true,
          resource_type: 'image',
          allowed_formats: ['jpg', 'png', 'webp'],
        },
        (error, value) => (error ? reject(error) : resolve(value)),
      );
      stream.end(req.file.buffer);
    });
    equipment.imageUrl = result.secure_url;
    await equipment.save();
    await audit(req, 'upload image', 'equipment', equipment);
    res.json({ success: true, data: equipment });
  },
);
