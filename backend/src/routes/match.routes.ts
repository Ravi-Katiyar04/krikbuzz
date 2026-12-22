import { Router } from 'express';
import {
  getMatchBallsHandler,
  getMatchByIdHandler,
  getMatchesHandler,
} from '../controllers/match.controller.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  listBallsQuerySchema,
  listMatchesQuerySchema,
  matchIdParamSchema,
} from '../validators/match.validator.js';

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

export default matchRouter;
