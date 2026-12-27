import { z } from 'zod';
import { id, schemas } from '../../validators/resources.js';
export const registerSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().toLowerCase(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[\d ]{10,17}$/, 'Enter your mobile number.')
      .refine((v) => v.replace(/\D/g, '').length >= 10, {
        message: 'Enter your mobile number.',
      }),
    village: id.optional(),
    villageName: z.string().trim().min(2).max(100).optional(),
    password: schemas.users.shape.password,
    confirmPassword: z.string().min(12).max(72),
  })
  .strict()
  .refine((data) => Boolean(data.village) !== Boolean(data.villageName), {
    path: ['village'],
    message: 'Choose your village.',
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });
const challengeId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, 'Invalid verification request. Sign in again.');
export const verifyOtpSchema = z
  .object({
    challengeId,
    otp: z
      .string()
      .regex(/^\d{6}$/, 'Enter the six-digit code from your email.'),
  })
  .strict();
export const resendOtpSchema = z.object({ challengeId }).strict();
export const forgotPasswordSchema = z
  .object({
    email: z.string().trim().email().toLowerCase(),
  })
  .strict();
export const resetPasswordSchema = z
  .object({
    password: schemas.users.shape.password,
    confirmPassword: z.string(),
    challengeId,
    otp: verifyOtpSchema.shape.otp,
  })
  .strict()
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });
