import type { Response } from 'express';
import type { ValidatedRequest } from '../middleware/validate.js';
import { signupUser } from '../services/auth.service.js';
import type { SignupInput } from '../validators/auth.validator.js';

export const signupHandler = async (
  req: ValidatedRequest<unknown, unknown, SignupInput>,
  res: Response
): Promise<void> => {
  const result = await signupUser(req.validated!.body);
  res.status(201).json(result);
};
