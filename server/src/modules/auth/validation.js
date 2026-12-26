import { z } from 'zod';
import { schemas } from '../../validators/resources.js';
export const registerSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().toLowerCase(),
    password: schemas.users.shape.password,
    confirmPassword: z.string().min(12).max(72),
  })
  .strict()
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
