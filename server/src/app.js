import express from 'express';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { api } from './routes/api.js';
import {
  requestContext,
  originGuard,
  rejectOperators,
} from './middleware/security.js';
import { errorHandler } from './middleware/errors.js';
import { openapi } from './config/openapi.js';
export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use(
  requestContext,
  helmet({
    contentSecurityPolicy: {
      directives: {
        // Coverage map tiles and equipment photos stored on Cloudinary.
        'img-src': [
          "'self'",
          'data:',
          'blob:',
          'https://tile.openstreetmap.org',
          'https://res.cloudinary.com',
        ],
      },
    },
  }),
  cors({ origin: env.CLIENT_ORIGIN, credentials: true }),
);
app.use(express.json({ limit: '100kb' }), cookieParser());
if (env.NODE_ENV !== 'test') app.use(morgan('combined'));
app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: env.NODE_ENV === 'test' ? 10000 : 1000,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      error: { message: 'Too many requests. Please try again later.' },
    },
  }),
);
app.get('/api/health', (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({
    success: ready,
    data: {
      status: ready ? 'ready' : 'unavailable',
      database: ready ? 'connected' : 'disconnected',
    },
  });
});
app.get('/api/v1/openapi.json', (_req, res) => res.json(openapi));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi));
app.use('/api/v1', originGuard, rejectOperators, api);
if (env.NODE_ENV === 'production') {
  const client = fileURLToPath(new URL('../../client/dist/', import.meta.url));
  app.use(express.static(client));
  app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) =>
    res.sendFile(path.join(client, 'index.html')),
  );
}
app.use((_req, res) =>
  res
    .status(404)
    .json({ success: false, error: { message: 'Endpoint not found.' } }),
);
app.use(errorHandler);
