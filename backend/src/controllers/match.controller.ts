import type { Response } from 'express';
import type { ValidatedRequest } from '../middleware/validate.js';
import { listBallsByMatch } from '../services/ball.service.js';
import { getMatchById, listMatches } from '../services/match.service.js';
import { controlSimulation } from '../services/simulation.service.js';
import type {
  ListBallsQuery,
  ListMatchesQuery,
  MatchIdParam,
  SimulateMatchBody,
} from '../validators/match.validator.js';

export const getMatchesHandler = async (
  req: ValidatedRequest<unknown, ListMatchesQuery>,
  res: Response
): Promise<void> => {
  const query = req.validated!.query;
  const result = await listMatches(query);
  res.status(200).json(result);
};

export const getMatchByIdHandler = async (
  req: ValidatedRequest<MatchIdParam>,
  res: Response
): Promise<void> => {
  const { id } = req.validated!.params;
  const match = await getMatchById(id);
  res.status(200).json({ data: match });
};

export const getMatchBallsHandler = async (
  req: ValidatedRequest<MatchIdParam, ListBallsQuery>,
  res: Response
): Promise<void> => {
  const { id } = req.validated!.params;
  const query = req.validated!.query;
  const result = await listBallsByMatch(id, query);
  res.status(200).json(result);
};

export const simulateMatchHandler = async (
  req: ValidatedRequest<MatchIdParam, unknown, SimulateMatchBody>,
  res: Response
): Promise<void> => {
  const { id } = req.validated!.params;
  const { action, intervalMs } = req.validated!.body;
  const result = await controlSimulation(id, action, intervalMs);
  res.status(200).json(result);
};
