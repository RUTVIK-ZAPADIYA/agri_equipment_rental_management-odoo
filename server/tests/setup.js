import { randomUUID } from 'node:crypto';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomUUID() + randomUUID();
process.env.CLIENT_ORIGIN = 'http://127.0.0.1:5173';
process.env.MONGODB_URI = process.env.AGRI_TEST_MONGODB_URI || `mongodb://127.0.0.1:27017/agri_test_${process.pid}_${Date.now()}`;
