import { emailTransport } from '../src/services/email.js';
import { env } from '../src/config/env.js';

function verificationError(error) {
  const missing = [
    'SMTP_HOST',
    'SMTP_USER',
    'SMTP_PASS',
    'SMTP_FROM_EMAIL',
  ].filter((key) => !env[key]);
  if (missing.length) return `Set ${missing.join(', ')} in server/.env.`;
  if (error.code === 'EAUTH' && env.SMTP_HOST === 'smtp.gmail.com')
    return 'Gmail rejected authentication. Check the full Gmail address in SMTP_USER and Google app password in SMTP_PASS.';
  if (error.status) return error.message;
  return `SMTP verification failed (${error.code || 'unknown error'}). Check SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS and your provider settings.`;
}

try {
  await emailTransport().verify();
  console.log(
    'SMTP connection, TLS and authentication succeeded. No email was sent.',
  );
} catch (error) {
  console.error(verificationError(error));
  process.exitCode = 1;
}
