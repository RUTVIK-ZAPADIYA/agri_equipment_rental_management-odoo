import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { ApiError } from '../utils/errors.js';
export function errorHandler(error, req, res, _next) {
  let status = error.status || 500;
  let message = error.message;
  let details = error.details;
  if (error instanceof ZodError) {
    status = 422;
    message = 'Please check the form fields.';
    details = error.issues.map((i) => ({
      field: i.path.join('.'),
      message: i.message,
    }));
  }
  if (error.name === 'VersionError') {
    status = 409;
    message = 'The record changed. Refresh and retry.';
  }
  if (error.code === 11000) {
    status = 409;
    message = 'A record with these unique details already exists.';
  }
  if (
    ['CastError', 'ValidationError', 'StrictModeError'].includes(error.name)
  ) {
    status = 422;
    message = 'Invalid record data.';
  }
  if (error.name === 'MulterError') {
    status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 422;
    message =
      error.code === 'LIMIT_FILE_SIZE'
        ? 'Image must be at most 5 MB.'
        : 'Invalid upload. Send one image file.';
  }
  if (status >= 500) {
    if (env.NODE_ENV !== 'test') console.error(`[${req.requestId}]`, error);
    if (!(error instanceof ApiError))
      message = 'An unexpected server error occurred.';
  }
  res.status(status).json({
    success: false,
    error: {
      message,
      ...(details ? { details } : {}),
      requestId: req.requestId,
    },
  });
}
