import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requestSignIn, verifyOtp, resendOtp } from './service.js';
import {
  verifyOtpSchema,
  resendOtpSchema,
  registerSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from './validation.js';
import {
  register,
  resendRegistration,
  verifyRegistration,
} from './registration-service.js';
import { loginSchema } from '../../validators/resources.js';
import {
  authenticate,
  cookieName,
  cookieOptions,
} from '../../middleware/security.js';
import { User } from '../../models/index.js';
import { effective } from '../../config/permissions.js';
import { env } from '../../config/env.js';
import { audit } from '../../services/audit.js';
import { openAccount } from '../farmer/access.js';
import { forgotPassword, resetPassword } from './password-reset-service.js';
export const authRouter = Router();
const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === 'test' ? 200 : 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    error: { message: 'Too many login attempts. Try again in 15 minutes.' },
  },
});
authRouter.post('/login', loginLimit, async (req, res) => {
  const challenge = await requestSignIn(loginSchema.parse(req.body));
  res.set('Cache-Control', 'no-store').json({ success: true, data: challenge });
});
authRouter.post('/register', loginLimit, async (req, res) =>
  res
    .set('Cache-Control', 'no-store')
    .status(202)
    .json({
      success: true,
      data: await register(registerSchema.parse(req.body)),
    }),
);
const otpLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === 'test' ? 1000 : 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    error: { message: 'Too many verification attempts. Try again later.' },
  },
});
authRouter.post('/resend-otp', otpLimit, async (req, res) =>
  res.set('Cache-Control', 'no-store').json({
    success: true,
    data: await resendOtp(resendOtpSchema.parse(req.body)),
  }),
);
authRouter.post('/forgot-password', loginLimit, async (req, res) =>
  res
    .set('Cache-Control', 'no-store')
    .status(202)
    .json({
      success: true,
      data: await forgotPassword(forgotPasswordSchema.parse(req.body)),
    }),
);
authRouter.post('/reset-password', otpLimit, async (req, res) =>
  res.set('Cache-Control', 'no-store').json({
    success: true,
    data: await resetPassword(req, resetPasswordSchema.parse(req.body)),
  }),
);
authRouter.post('/resend-registration-otp', otpLimit, async (req, res) =>
  res.set('Cache-Control', 'no-store').json({
    success: true,
    data: await resendRegistration(resendOtpSchema.parse(req.body)),
  }),
);
authRouter.post('/verify-registration', otpLimit, async (req, res) =>
  res
    .set('Cache-Control', 'no-store')
    .status(201)
    .json({
      success: true,
      data: await verifyRegistration(req, res, verifyOtpSchema.parse(req.body)),
    }),
);
authRouter.post('/verify-otp', otpLimit, async (req, res) => {
  const { user, token } = await verifyOtp(req, verifyOtpSchema.parse(req.body));
  if (user.role === 'Farmer') {
    // Farmers never receive a team session, only their own.
    await openAccount(req, res, user);
    return res
      .set('Cache-Control', 'no-store')
      .json({ success: true, data: { portal: '/farmer' } });
  }
  res.cookie(cookieName, token, {
    ...cookieOptions,
    maxAge: Number.parseInt(env.JWT_EXPIRES_IN) * 3600000,
  });
  res.set('Cache-Control', 'no-store').json({
    success: true,
    data: { user, permissions: effective(user) },
  });
});
authRouter.get('/me', authenticate, (req, res) =>
  res.set('Cache-Control', 'no-store').json({
    success: true,
    data: { user: req.user, permissions: effective(req.user) },
  }),
);
authRouter.post(
  '/logout',
  async (req, res, next) => {
    if (!req.cookies[cookieName])
      return res
        .clearCookie(cookieName, cookieOptions)
        .set('Cache-Control', 'no-store')
        .json({ success: true, data: null });
    await authenticate(req, res, (error) => {
      if (!error) return next();
      if (error.status !== 401) return next(error);
      res
        .clearCookie(cookieName, cookieOptions)
        .set('Cache-Control', 'no-store')
        .json({ success: true, data: null });
    });
  },
  async (req, res) => {
    await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
    await audit(req, 'logout', 'users', req.user);
    res
      .clearCookie(cookieName, cookieOptions)
      .set('Cache-Control', 'no-store')
      .json({ success: true, data: null });
  },
);
