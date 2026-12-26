import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { signIn } from './service.js';
import { loginSchema } from '../../validators/resources.js';
import {
  authenticate,
  cookieName,
  cookieOptions,
} from '../../middleware/security.js';
import { User } from '../../models/index.js';
import { permissions } from '../../config/permissions.js';
import { env } from '../../config/env.js';
import { audit } from '../../services/audit.js';
export const authRouter = Router();
const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === 'test' ? 200 : 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    error: { message: 'Too many login attempts. Try again in 15 minutes.' },
  },
});
authRouter.post('/login', loginLimit, async (req, res) => {
  const { user, token } = await signIn(req, loginSchema.parse(req.body));
  res.cookie(cookieName, token, {
    ...cookieOptions,
    maxAge: Number.parseInt(env.JWT_EXPIRES_IN) * 3600000,
  });
  res.json({
    success: true,
    data: { user, permissions: permissions[user.role] },
  });
});
authRouter.get('/me', authenticate, (req, res) =>
  res.json({
    success: true,
    data: { user: req.user, permissions: permissions[req.user.role] },
  }),
);
authRouter.post('/logout', authenticate, async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
  await audit(req, 'logout', 'users', req.user);
  res
    .clearCookie(cookieName, cookieOptions)
    .json({ success: true, data: null });
});
