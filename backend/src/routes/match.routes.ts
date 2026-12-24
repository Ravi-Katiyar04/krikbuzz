import { Router } from 'express';
import {
  getMatchBallsHandler,
  getMatchByIdHandler,
  getMatchesHandler,
  simulateMatchHandler,
} from '../controllers/match.controller.js';
import {
  getLeaderboardHandler,
  submitPredictionHandler,
} from '../controllers/prediction.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  listBallsQuerySchema,
  listMatchesQuerySchema,
  matchIdParamSchema,
  simulateMatchBodySchema,
} from '../validators/match.validator.js';
import {
  leaderboardQuerySchema,
  submitPredictionBodySchema,
} from '../validators/prediction.validator.js';

const matchRouter = Router();

matchRouter.get('/', validate({ query: listMatchesQuerySchema }), asyncHandler(getMatchesHandler));

matchRouter.get(
  '/:id',
  validate({ params: matchIdParamSchema }),
  asyncHandler(getMatchByIdHandler)
);

matchRouter.get(
  '/:id/balls',
  validate({ params: matchIdParamSchema, query: listBallsQuerySchema }),
  asyncHandler(getMatchBallsHandler)
);

matchRouter.post(
  '/:id/simulate',
  authenticate,
  authorize('admin'),
  validate({ params: matchIdParamSchema, body: simulateMatchBodySchema }),
  asyncHandler(simulateMatchHandler)
);

matchRouter.post(
  '/:id/predictions',
  authenticate,
  authorize('fan'),
  validate({ params: matchIdParamSchema, body: submitPredictionBodySchema }),
  asyncHandler(submitPredictionHandler)
);

matchRouter.get(
  '/:id/leaderboard',
  validate({ params: matchIdParamSchema, query: leaderboardQuerySchema }),
  asyncHandler(getLeaderboardHandler)
);

export default matchRouter;
