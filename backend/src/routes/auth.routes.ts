import { Router } from 'express';
import {
  adminCheckHandler,
  loginHandler,
  meHandler,
  signupHandler,
} from '../controllers/auth.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { loginSchema, signupSchema } from '../validators/auth.validator.js';

const authRouter = Router();

authRouter.post('/signup', validate({ body: signupSchema }), asyncHandler(signupHandler));
authRouter.post('/login', validate({ body: loginSchema }), asyncHandler(loginHandler));
authRouter.get('/me', authenticate, asyncHandler(meHandler));
authRouter.get('/admin-check', authenticate, authorize('admin'), asyncHandler(adminCheckHandler));

export default authRouter;
