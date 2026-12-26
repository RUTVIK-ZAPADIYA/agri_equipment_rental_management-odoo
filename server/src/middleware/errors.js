import { ZodError } from 'zod';
import { env } from '../config/env.js';
export function errorHandler(error, req, res, _next) {
  let status = error.status || 500;
  let message = error.message;
  let details = error.details;
  if (error instanceof ZodError) { status = 422; message = 'Please check the form fields.'; details = error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })); }
  if (error.code === 11000) { status = 409; message = 'A record with these unique details already exists.'; }
  if (['CastError', 'ValidationError', 'StrictModeError'].includes(error.name)) { status = 422; message = 'Invalid record data.'; }
  if (status >= 500) { if (env.NODE_ENV !== 'test') console.error(`[${req.requestId}]`, error); message = 'An unexpected server error occurred.'; }
  res.status(status).json({ success: false, error: { message, ...(details ? { details } : {}), requestId: req.requestId } });
}
