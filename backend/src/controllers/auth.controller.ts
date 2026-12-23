import type { Response } from 'express';
import type { ValidatedRequest } from '../middleware/validate.js';
import { loginUser, signupUser } from '../services/auth.service.js';
import type { LoginInput, SignupInput } from '../validators/auth.validator.js';

export const signupHandler = async (
  req: ValidatedRequest<unknown, unknown, SignupInput>,
  res: Response
): Promise<void> => {
  const result = await signupUser(req.validated!.body);
  res.status(201).json(result);
};

export const loginHandler = async (
  req: ValidatedRequest<unknown, unknown, LoginInput>,
  res: Response
): Promise<void> => {
  const result = await loginUser(req.validated!.body);
  res.status(200).json(result);
};
