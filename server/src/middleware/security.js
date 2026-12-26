import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { allows } from '../config/permissions.js';
import { User } from '../models/index.js';
import { ApiError, assert } from '../utils/errors.js';
export const cookieName =
  env.NODE_ENV === 'production'
    ? '__Host-agri_session'
    : env.NODE_ENV === 'development' &&
        env.MONGODB_URI.endsWith('?replicaSet=agriDev')
      ? 'agri_replica_session'
      : 'agri_session';
export const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/',
};
export function requestContext(req, res, next) {
  req.requestId = randomUUID();
  res.setHeader('X-Request-ID', req.requestId);
  next();
}
export function originGuard(req, _res, next) {
  if (
    !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
    req.headers.origin !== env.CLIENT_ORIGIN
  )
    return next(new ApiError(403, 'Request origin is not allowed.'));
  next();
}
export function rejectOperators(req, _res, next) {
  const inspect = (value) => {
    if (!value || typeof value !== 'object') return;
    for (const key of Object.keys(value)) {
      if (
        key.startsWith('$') ||
        key.includes('.') ||
        ['__proto__', 'constructor', 'prototype'].includes(key)
      )
        throw new ApiError(400, 'Invalid input key.');
      inspect(value[key]);
    }
  };
  inspect(req.body);
  inspect(req.query);
  next();
}
export async function authenticate(req, _res, next) {
  try {
    const token = req.cookies[cookieName];
    assert(token, 401, 'Please sign in.');
    const claims = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: 'agri-rental',
      audience: 'agri-internal',
    });
    const user = await User.findOne({
      _id: claims.sub,
      active: true,
      deletedAt: null,
    });
    assert(
      user && claims.version === user.tokenVersion,
      401,
      'Session has expired. Please sign in.',
    );
    req.user = user;
    next();
  } catch (error) {
    if (
      [
        'JsonWebTokenError',
        'TokenExpiredError',
        'NotBeforeError',
        'CastError',
      ].includes(error.name)
    )
      return next(new ApiError(401, 'Session has expired. Please sign in.'));
    // Infrastructure failures must not masquerade as invalid sessions or successful logout.
    next(error);
  }
}
export const authorize = (permission) => (req, _res, next) =>
  allows(req.user, permission)
    ? next()
    : next(new ApiError(403, 'You do not have permission for this action.'));
