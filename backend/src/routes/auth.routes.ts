import { Router } from 'express';
import { loginHandler, signupHandler } from '../controllers/auth.controller.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { loginSchema, signupSchema } from '../validators/auth.validator.js';

const authRouter = Router();

authRouter.post('/signup', validate({ body: signupSchema }), asyncHandler(signupHandler));
authRouter.post('/login', validate({ body: loginSchema }), asyncHandler(loginHandler));

export default authRouter;
