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
  Notification,
} from '../models/index.js';
import { id, listSchema } from '../validators/resources.js';
import { assert, ApiError } from '../utils/errors.js';
import { audit } from '../services/audit.js';
import { createBooking } from '../modules/bookings/service.js';
export const api = Router();
api.use('/auth', authRouter);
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
  authorize('farmers:read'),
  async (req, res) => {
    const { page, limit, farmer } = listSchema.parse(req.query);
    const filter = farmer ? { farmer } : {};
    const [items, total] = await Promise.all([
      Booking.find(filter)
        .populate('farmer', 'name')
        .populate('service', 'name')
        .sort({ startAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Booking.countDocuments(filter),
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
  },
);
api.post(
  '/bookings',
  authenticate,
  authorize('farmers:write'),
  async (req, res) =>
    res.status(201).json({ success: true, data: await createBooking(req) }),
);
api.get('/notifications', authenticate, async (req, res) =>
  res.json({
    success: true,
    data: await Notification.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(30),
  }),
);
api.patch('/notifications/:id/read', authenticate, async (req, res) => {
  const record = await Notification.findOneAndUpdate(
    { _id: id.parse(req.params.id), user: req.user._id },
    { $set: { readAt: new Date() } },
    { returnDocument: 'after' },
  );
  assert(record, 404, 'Notification not found.');
  res.json({ success: true, data: record });
});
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
