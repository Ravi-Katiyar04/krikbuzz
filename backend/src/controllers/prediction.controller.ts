import type { Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { ValidatedRequest } from '../middleware/validate.js';
import { submitOverPrediction } from '../services/prediction.service.js';
import { ApiError } from '../utils/apiError.js';
import type { MatchIdParam } from '../validators/match.validator.js';
import type { SubmitPredictionBody } from '../validators/prediction.validator.js';

export const submitPredictionHandler = async (
  req: AuthenticatedRequest & ValidatedRequest<MatchIdParam, unknown, SubmitPredictionBody>,
  res: Response
): Promise<void> => {
  if (!req.auth) {
    throw ApiError.unauthorized('Authentication required');
  }

  const { id } = req.validated!.params;
  const body = req.validated!.body;
  const prediction = await submitOverPrediction(id, req.auth.userId, body);

  res.status(201).json({ data: prediction });
};
