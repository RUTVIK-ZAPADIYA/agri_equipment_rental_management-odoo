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
  SMTP_HOST: z.string().trim().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_FROM_EMAIL: z.email().or(z.literal('')).default(''),
  SMTP_FROM_NAME: z.string().trim().min(1).max(100).default('AgriDesk'),
  // Online payment stays off until both keys are filled in.
  RAZORPAY_KEY_ID: z
    .string()
    .trim()
    .regex(/^(rzp_(test|live)_\w+)?$/, 'Copy the Key ID from Razorpay.')
    .default(''),
  RAZORPAY_KEY_SECRET: z.string().trim().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().trim().default(''),
  // Push notifications stay off without this pair. See scripts/push-env.js.
  VAPID_PUBLIC_KEY: z
    .string()
    .trim()
    .regex(/^([\w-]{87})?$/, 'Create the push keys with npm run push:keys.')
    .default(''),
  VAPID_PRIVATE_KEY: z
    .string()
    .trim()
    .regex(/^([\w-]{43})?$/, 'Create the push keys with npm run push:keys.')
    .default(''),
  OTP_EXPIRES_MINUTES: z.coerce.number().int().min(1).max(10).default(5),
  OTP_RESEND_SECONDS: z.coerce.number().int().min(30).max(300).default(60),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(10).default(5),
});
export const env = schema.parse(process.env);
if (env.NODE_ENV === 'production' && !env.CLIENT_ORIGIN.startsWith('https://'))
  throw new Error('Production CLIENT_ORIGIN must use HTTPS.');
