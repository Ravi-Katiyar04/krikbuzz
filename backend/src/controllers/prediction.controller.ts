import type { Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { ValidatedRequest } from '../middleware/validate.js';
import { getMatchLeaderboard, submitOverPrediction } from '../services/prediction.service.js';
import { ApiError } from '../utils/apiError.js';
import type { MatchIdParam } from '../validators/match.validator.js';
import type { LeaderboardQuery, SubmitPredictionBody } from '../validators/prediction.validator.js';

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

export const getLeaderboardHandler = async (
  req: ValidatedRequest<MatchIdParam, LeaderboardQuery>,
  res: Response
): Promise<void> => {
  const { id } = req.validated!.params;
  const query = req.validated!.query;
  const result = await getMatchLeaderboard(id, query);
  res.status(200).json(result);
};
