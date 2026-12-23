import { z } from 'zod';
import { env } from '../config/env.js';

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

export const matchIdParamSchema = z.object({
  id: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Match ID is required')
    .max(64, 'Match ID cannot exceed 64 characters')
    .regex(/^[a-z0-9-]+$/, 'Match ID may only contain lowercase letters, numbers, and hyphens'),
});

export const listMatchesQuerySchema = z.object({
  page: strictIntParam(1).default(1),
  limit: strictIntParam(1, env.maxPageLimit).default(env.defaultPageLimit),
  status: z.enum(['upcoming', 'live', 'completed', 'abandoned']).optional(),
  format: z.enum(['T20', 'ODI', 'TEST']).optional(),
});

export const listBallsQuerySchema = z.object({
  since: strictIntParam(0).default(0),
  page: strictIntParam(1).default(1),
  limit: strictIntParam(1, env.maxPageLimit).default(Math.min(50, env.maxPageLimit)),
});

export const simulateMatchBodySchema = z.object({
  action: z.enum(['start', 'stop', 'restart']),
  intervalMs: z
    .number()
    .int('intervalMs must be an integer')
    .min(500, 'intervalMs must be at least 500ms')
    .max(60000, 'intervalMs cannot exceed 60000ms')
    .optional(),
});

export type MatchIdParam = z.infer<typeof matchIdParamSchema>;
export type ListMatchesQuery = z.infer<typeof listMatchesQuerySchema>;
export type ListBallsQuery = z.infer<typeof listBallsQuerySchema>;
export type SimulateMatchBody = z.infer<typeof simulateMatchBodySchema>;
