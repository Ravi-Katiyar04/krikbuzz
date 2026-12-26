import { Router } from 'express';
import { env } from '../config/env.js';
import {
  adminCheckHandler,
  loginHandler,
  meHandler,
  signupHandler,
} from '../controllers/auth.controller.js';
import { createSlidingWindowRateLimiter } from '../middleware/apiRateLimit.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { loginSchema, signupSchema } from '../validators/auth.validator.js';

export const authRateLimiter = createSlidingWindowRateLimiter({
  keyPrefix: 'auth',
  maxRequests: env.authRateLimitMax,
  windowMs: env.authRateLimitWindowMs,
  message: 'Too many authentication attempts. Please try again later.',
});

const authRouter = Router();

authRouter.post(
  '/signup',
  authRateLimiter.middleware,
  validate({ body: signupSchema }),
  asyncHandler(signupHandler)
);
authRouter.post(
  '/login',
  authRateLimiter.middleware,
  validate({ body: loginSchema }),
  asyncHandler(loginHandler)
);
authRouter.get('/me', authenticate, asyncHandler(meHandler));
authRouter.get('/admin-check', authenticate, authorize('admin'), asyncHandler(adminCheckHandler));

export default authRouter;
