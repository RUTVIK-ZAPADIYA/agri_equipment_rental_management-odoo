import { Router } from 'express';
import { z } from 'zod';
import * as M from '../../models/index.js';
import { atomic } from '../../config/db.js';
import { allows } from '../../config/permissions.js';
import { authenticate } from '../../middleware/security.js';
import { audit, difference } from '../../services/audit.js';
import { photoUpload } from '../../services/photos.js';
import { assert } from '../../utils/errors.js';
import { id } from '../../validators/resources.js';
/** What people may change about themselves. Email, role and access are not here. */
const optional = (max) => z.string().trim().max(max).nullable().optional();
const phone = z
  .string()
  .trim()
  .regex(/^[0-9+ -]{7,20}$/, 'Enter a valid phone number.');
export const profileSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter your full name.').max(150),
    phone: phone.nullable(),
    alternatePhone: phone.nullable(),
    jobTitle: optional(80),
    bio: optional(500),
    dateOfBirth: z.iso
      .date()
      .refine(
        (v) => v > '1900-01-01' && new Date(v) < new Date(),
        'Enter a date in the past.',
      )
      .nullable(),
    address: optional(300),
    city: optional(80),
    state: optional(80),
    pinCode: z
      .string()
      .trim()
      .regex(/^[1-9][0-9]{5}$/, 'Enter a six-digit PIN code.')
      .nullable(),
  })
  .partial()
  .strict();
export const profileRouter = Router();
profileRouter.patch('/me', authenticate, async (req, res) => {
  const input = profileSchema.parse(req.body);
  const set = {};
  const unset = {};
  for (const [key, value] of Object.entries(input))
    if (value === null || value === '') unset[key] = 1;
    else set[key] = value;
  const user = await atomic(async (session) => {
    const saved = await M.User.findOneAndUpdate(
      { _id: req.user._id },
      {
        ...(Object.keys(set).length ? { $set: set } : {}),
        ...(Object.keys(unset).length ? { $unset: unset } : {}),
      },
      { returnDocument: 'after', runValidators: true, session },
    );
    // Dispatch and farmers use the employee record, so both show the same person.
    const shared = Object.fromEntries(
      ['name', 'phone'].filter((k) => set[k]).map((k) => [k, set[k]]),
    );
    if (Object.keys(shared).length)
      await M.Employee.updateOne(
        { user: saved._id },
        { $set: shared },
        { session },
      );
    await audit(
      req,
      'update profile',
      'users',
      saved,
      session,
      difference(req.user.toObject(), {
        ...set,
        ...Object.fromEntries(Object.keys(unset).map((k) => [k, null])),
      }),
    );
    return saved;
  });
  res.json({ success: true, data: user });
});
const kinds = [
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/png', (b) => b.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n'],
  [
    'image/webp',
    (b) =>
      b.toString('latin1', 0, 4) === 'RIFF' &&
      b.toString('latin1', 8, 12) === 'WEBP',
  ],
];
// Browsers shrink the picture first, so it is small enough for the database.
const largest = 512 * 1024;
profileRouter.post('/me/photo', authenticate, photoUpload, async (req, res) => {
  const data = req.file?.buffer;
  const type = data && kinds.find(([, match]) => match(data))?.[0];
  assert(type, 422, 'Choose a JPEG, PNG or WebP photograph.');
  assert(data.length <= largest, 422, 'Choose a picture smaller than 512 KB.');
  await M.UserPhoto.updateOne(
    { user: req.user._id },
    { $set: { data, type } },
    { upsert: true },
  );
  const user = await M.User.findByIdAndUpdate(
    req.user._id,
    { $set: { photoAt: new Date() } },
    { returnDocument: 'after' },
  );
  await audit(req, 'change profile photo', 'users', user);
  res.json({ success: true, data: user });
});
profileRouter.delete('/me/photo', authenticate, async (req, res) => {
  await M.UserPhoto.deleteOne({ user: req.user._id });
  const user = await M.User.findByIdAndUpdate(
    req.user._id,
    { $unset: { photoAt: 1 } },
    { returnDocument: 'after' },
  );
  await audit(req, 'remove profile photo', 'users', user);
  res.json({ success: true, data: user });
});
profileRouter.get('/:id/photo', authenticate, async (req, res) => {
  const who = id.parse(req.params.id);
  assert(
    who === req.user.id || allows(req.user, 'users:read'),
    403,
    'You do not have permission for this action.',
  );
  const photo = await M.UserPhoto.findOne({ user: who });
  assert(photo, 404, 'No photograph has been added.');
  // The address changes with every new picture.
  res
    .set('Cache-Control', 'private, max-age=31536000, immutable')
    .type(photo.type)
    .send(photo.data);
});
