import { z } from 'zod';
import { env } from '../config/env.js';
import { PREDICTION_BUCKETS } from '../simulation/predictions.js';

const strictIntParam = (min: number, max?: number) =>
  z.preprocess(
    (val) => {
      if (val === undefined) return undefined;
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (trimmed === '' || !/^\d+$/.test(trimmed)) return NaN;
        return Number(trimmed);
      }
      return val;
    },
    max !== undefined
      ? z.number().int('Must be an integer').min(min).max(max)
      : z.number().int('Must be an integer').min(min)
  );

export const submitPredictionBodySchema = z.object({
  innings: z.number().int('innings must be an integer').min(1).max(2),
  over: z.number().int('over must be a non-negative integer').min(0),
  bucket: z.enum(PREDICTION_BUCKETS),
});

export const leaderboardQuerySchema = z.object({
  page: strictIntParam(1).default(1),
  limit: strictIntParam(1, env.maxPageLimit).default(20),
});

export type SubmitPredictionBody = z.infer<typeof submitPredictionBodySchema>;
export type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;
