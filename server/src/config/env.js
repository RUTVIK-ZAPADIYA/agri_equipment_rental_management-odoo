import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
dotenv.config({
  path: fileURLToPath(new URL('../../.env', import.meta.url)),
  quiet: true,
});
const schema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z
    .string()
    .regex(/^mongodb(?:\+srv)?:\/\//)
    .default('mongodb://127.0.0.1:27017/agri_rental'),
  JWT_SECRET: z
    .string()
    .min(32)
    .refine(
      (value) => !value.startsWith('replace-with-'),
      'Replace the sample JWT secret with a random value.',
    ),
  CLIENT_ORIGIN: z
    .url()
    .default('http://127.0.0.1:5173')
    .refine(
      (value) => value === new URL(value).origin,
      'Use an origin without a path or trailing slash.',
    ),
  JWT_EXPIRES_IN: z.enum(['1h', '4h', '8h', '12h']).default('8h'),
});
export const env = schema.parse(process.env);
if (env.NODE_ENV === 'production' && !env.CLIENT_ORIGIN.startsWith('https://'))
  throw new Error('Production CLIENT_ORIGIN must use HTTPS.');
