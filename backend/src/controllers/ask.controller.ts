import type { Response } from 'express';
import type { ValidatedRequest } from '../middleware/validate.js';
import { askTheMatch } from '../services/askMatch.service.js';
import type { AskMatchBody } from '../validators/ask.validator.js';
import type { MatchIdParam } from '../validators/match.validator.js';

export const askMatchHandler = async (
  req: ValidatedRequest<MatchIdParam, unknown, AskMatchBody>,
  res: Response
): Promise<void> => {
  const { id } = req.validated!.params;
  const { question } = req.validated!.body;
  const result = await askTheMatch(id, question);
  res.status(200).json(result);
};
