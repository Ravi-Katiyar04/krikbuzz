import { describe, expect, it } from 'vitest';
import {
  evaluatePredictionBucket,
  getBucketForRuns,
  PREDICTION_POINTS,
} from '../../src/simulation/predictions.js';
import {
  leaderboardQuerySchema,
  submitPredictionBodySchema,
} from '../../src/validators/prediction.validator.js';

describe('prediction buckets, scoring rules, and validators', () => {
  it('maps over run totals into the exact required buckets', () => {
    expect(getBucketForRuns(0)).toBe('0-5');
    expect(getBucketForRuns(5)).toBe('0-5');
    expect(getBucketForRuns(6)).toBe('6-10');
    expect(getBucketForRuns(10)).toBe('6-10');
    expect(getBucketForRuns(11)).toBe('11+');
    expect(getBucketForRuns(28)).toBe('11+');
  });

  it('awards 10 points for exact, 3 for adjacent, and 0 for opposite buckets', () => {
    expect(evaluatePredictionBucket('0-5', 3)).toEqual({
      actualBucket: '0-5',
      outcome: 'exact',
      pointsAwarded: PREDICTION_POINTS.exact,
    });
    expect(evaluatePredictionBucket('6-10', 9)).toEqual({
      actualBucket: '6-10',
      outcome: 'exact',
      pointsAwarded: 10,
    });
    expect(evaluatePredictionBucket('11+', 15)).toEqual({
      actualBucket: '11+',
      outcome: 'exact',
      pointsAwarded: 10,
    });

    // Adjacent buckets (distance 1)
    expect(evaluatePredictionBucket('0-5', 7).pointsAwarded).toBe(3);
    expect(evaluatePredictionBucket('6-10', 4).pointsAwarded).toBe(3);
    expect(evaluatePredictionBucket('6-10', 12).pointsAwarded).toBe(3);
    expect(evaluatePredictionBucket('11+', 10).pointsAwarded).toBe(3);

    // Opposite buckets (distance 2)
    expect(evaluatePredictionBucket('0-5', 14)).toEqual({
      actualBucket: '11+',
      outcome: 'miss',
      pointsAwarded: 0,
    });
    expect(evaluatePredictionBucket('11+', 2)).toEqual({
      actualBucket: '0-5',
      outcome: 'miss',
      pointsAwarded: 0,
    });
  });

  it('validates prediction body and leaderboard query schemas', () => {
    expect(submitPredictionBodySchema.parse({ innings: 1, over: 5, bucket: '6-10' })).toEqual({
      innings: 1,
      over: 5,
      bucket: '6-10',
    });
    expect(
      submitPredictionBodySchema.safeParse({ innings: 1, over: 5, bucket: '11-15' }).success
    ).toBe(false);
    expect(
      submitPredictionBodySchema.safeParse({ innings: 3, over: 1, bucket: '0-5' }).success
    ).toBe(false);
    expect(
      submitPredictionBodySchema.safeParse({ innings: 1, over: -1, bucket: '0-5' }).success
    ).toBe(false);

    expect(leaderboardQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(leaderboardQuerySchema.parse({ page: '2', limit: '10' })).toEqual({
      page: 2,
      limit: 10,
    });
    expect(leaderboardQuerySchema.safeParse({ page: '0' }).success).toBe(false);
  });
});
