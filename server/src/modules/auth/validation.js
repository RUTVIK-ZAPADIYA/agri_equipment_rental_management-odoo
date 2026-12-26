import { z } from 'zod';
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
