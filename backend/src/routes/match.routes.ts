import { Router } from 'express';
import { env } from '../config/env.js';
import { askMatchHandler } from '../controllers/ask.controller.js';
import { getChatHistoryHandler, sendChatMessageHandler } from '../controllers/chat.controller.js';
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
import { createSlidingWindowRateLimiter } from '../middleware/apiRateLimit.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { chatRateLimit } from '../middleware/chatRateLimit.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { askMatchBodySchema } from '../validators/ask.validator.js';
import { listChatQuerySchema, sendChatBodySchema } from '../validators/chat.validator.js';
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

export const askRateLimiter = createSlidingWindowRateLimiter({
  keyPrefix: 'ask',
  maxRequests: env.askRateLimitMax,
  windowMs: env.askRateLimitWindowMs,
  message: 'Too many Ask the Match questions. Please wait a moment and try again.',
});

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

matchRouter.get(
  '/:id/chat',
  validate({ params: matchIdParamSchema, query: listChatQuerySchema }),
  asyncHandler(getChatHistoryHandler)
);

matchRouter.post(
  '/:id/chat',
  authenticate,
  chatRateLimit,
  validate({ params: matchIdParamSchema, body: sendChatBodySchema }),
  asyncHandler(sendChatMessageHandler)
);

matchRouter.post(
  '/:id/ask',
  askRateLimiter.middleware,
  validate({ params: matchIdParamSchema, body: askMatchBodySchema }),
  asyncHandler(askMatchHandler)
);

export default matchRouter;
