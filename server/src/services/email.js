import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { ApiError, assert } from '../utils/errors.js';
let transport;
export function emailTransport() {
  assert(
    env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && env.SMTP_FROM_EMAIL,
    503,
    'Email verification is not configured. Ask your administrator to configure SMTP settings.',
  );
  if (!transport)
    transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      // Real SMTP connections require TLS. Isolated tests use a loopback SMTP sink.
      requireTLS: !env.SMTP_SECURE && env.NODE_ENV !== 'test',
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  return transport;
}
export async function sendLoginOtp(email, otp, purpose = 'sign-in') {
  const mailer = emailTransport();
  try {
    const result = await mailer.sendMail({
      from: { name: env.SMTP_FROM_NAME, address: env.SMTP_FROM_EMAIL },
      to: email,
      subject: `Your AgriDesk ${purpose} verification code`,
      text: `Your AgriDesk ${purpose} code is: ${otp}\n\nThis code expires in ${env.OTP_EXPIRES_MINUTES} minutes and can be used once. Do not share it. If you did not request this code, ignore this email.`,
    });
    if (!result.accepted?.length || result.rejected?.length)
      throw new Error('Recipient rejected');
  } catch {
    throw new ApiError(
      503,
      'We could not send the verification email. Check the SMTP configuration or try again later.',
    );
  }
}
