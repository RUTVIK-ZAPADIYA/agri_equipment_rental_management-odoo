import { emailTransport } from '../src/services/email.js';
try {
  await emailTransport().verify();
  console.log(
    'SMTP connection, TLS and authentication succeeded. No email was sent.',
  );
} catch (error) {
  console.error(
    error.status
      ? error.message
      : 'SMTP verification failed. Check SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS and your provider settings.',
  );
  process.exitCode = 1;
}
