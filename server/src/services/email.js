import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { ApiError, assert } from '../utils/errors.js';
import { verificationEmail } from './verification-email.js';
let transport;
/** Sample records use addresses that can never receive mail (RFC 2606). */
export const canReceive = (address) =>
  Boolean(address) &&
  (env.NODE_ENV === 'test' ||
    !/[@.](?:example(?:\.(?:com|net|org))?|invalid|test|localhost)$/i.test(
      address,
    ));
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
      // An open connection saves the handshake, so sign-in codes leave sooner.
      ...(env.NODE_ENV === 'test' ? {} : { pool: true, maxConnections: 3 }),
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
      ...verificationEmail(otp, purpose),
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
