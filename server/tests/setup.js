import { randomUUID } from 'node:crypto';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomUUID() + randomUUID();
process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5173';
process.env.MONGODB_URI =
  process.env.AGRI_TEST_MONGODB_URI ||
  `mongodb://127.0.0.1:27017/agri_test_${process.pid}_${Date.now()}`;
const testDatabase = process.env.MONGODB_URI.split('?')[0].split('/').pop();
if (!testDatabase.startsWith('agri_test_'))
  throw new Error(
    'Refusing to initialize a database without an agri_test_ name.',
  );
