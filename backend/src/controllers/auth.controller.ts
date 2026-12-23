import type { Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { ValidatedRequest } from '../middleware/validate.js';
import { getCurrentUser, loginUser, signupUser } from '../services/auth.service.js';
import { ApiError } from '../utils/apiError.js';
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

export const meHandler = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!req.auth) {
    throw ApiError.unauthorized('Authentication required');
  }
  const result = await getCurrentUser(req.auth.userId);
  res.status(200).json(result);
};

export const adminCheckHandler = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  if (!req.auth) {
    throw ApiError.unauthorized('Authentication required');
  }
  res.status(200).json({
    status: 'ok',
    role: req.auth.role,
    userId: req.auth.userId,
  });
};
