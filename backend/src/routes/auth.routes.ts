import { Router } from 'express';
import { signupHandler } from '../controllers/auth.controller.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { signupSchema } from '../validators/auth.validator.js';

const authRouter = Router();

authRouter.post('/signup', validate({ body: signupSchema }), asyncHandler(signupHandler));

export default authRouter;
