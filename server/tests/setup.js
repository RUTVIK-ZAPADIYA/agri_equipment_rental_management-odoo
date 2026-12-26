import { randomUUID } from 'node:crypto';
import { mailbox, startMailbox } from './helpers/mailbox.js';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomUUID() + randomUUID();
process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5173';
process.env.SMTP_HOST = '127.0.0.1';
process.env.SMTP_PORT = String(await startMailbox());
process.env.SMTP_SECURE = 'false';
// A file whose tests are all skipped never runs its cleanup.
mailbox.server.unref();
process.env.SMTP_USER = 'test-sender';
process.env.SMTP_PASS = 'test-only-smtp-password';
process.env.SMTP_FROM_EMAIL = 'no-reply@agri.test';
// Tests never use the real payment keys. Each test sets its own.
for (const key of ['KEY_ID', 'KEY_SECRET', 'WEBHOOK_SECRET'])
  process.env['RAZORPAY_' + key] = '';
process.env.MONGODB_URI =
  process.env.AGRI_TEST_MONGODB_URI ||
  `mongodb://127.0.0.1:27017/agri_test_${process.pid}_${Date.now()}`;
const testDatabase = process.env.MONGODB_URI.split('?')[0].split('/').pop();
if (!testDatabase.startsWith('agri_test_'))
  throw new Error(
    'Refusing to initialize a database without an agri_test_ name.',
  );
