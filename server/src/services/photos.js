import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import { assert } from '../utils/errors.js';
export const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
}).single('image');
export async function storePhoto(file, folder, name) {
  const b = file?.buffer;
  assert(
    b &&
      ((b[0] === 255 && b[1] === 216 && b[2] === 255) ||
        b
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
        (b.toString('ascii', 0, 4) === 'RIFF' &&
          b.toString('ascii', 8, 12) === 'WEBP')),
    422,
    'Choose a JPEG, PNG or WebP photograph.',
  );
  assert(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET,
    503,
    'Configure Cloudinary to upload photographs.',
  );
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  const image = await new Promise((resolve, reject) =>
    cloudinary.uploader
      .upload_stream(
        {
          folder,
          // A repeated upload replaces the same image instead of adding another.
          ...(name ? { public_id: name, overwrite: true } : {}),
          resource_type: 'image',
          allowed_formats: ['jpg', 'png', 'webp'],
        },
        (e, r) => (e ? reject(e) : resolve(r)),
      )
      .end(b),
  );
  return image.secure_url;
}
