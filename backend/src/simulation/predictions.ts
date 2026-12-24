export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'] as const;

export type PredictionBucket = (typeof PREDICTION_BUCKETS)[number];
export type PredictionOutcome = 'exact' | 'adjacent' | 'miss';

export const PREDICTION_POINTS = {
  exact: 10,
  adjacent: 3,
  miss: 0,
} as const;

export const getBucketForRuns = (runs: number): PredictionBucket => {
  if (runs <= 5) {
    return '0-5';
  }
  if (runs <= 10) {
    return '6-10';
  }
  return '11+';
};

export const evaluatePredictionBucket = (
  predictedBucket: PredictionBucket,
  actualRuns: number
): {
  actualBucket: PredictionBucket;
  outcome: PredictionOutcome;
  pointsAwarded: number;
} => {
  const actualBucket = getBucketForRuns(actualRuns);
  const predictedIndex = PREDICTION_BUCKETS.indexOf(predictedBucket);
  const actualIndex = PREDICTION_BUCKETS.indexOf(actualBucket);
  const distance = Math.abs(predictedIndex - actualIndex);

  if (distance === 0) {
    return {
      actualBucket,
      outcome: 'exact',
      pointsAwarded: PREDICTION_POINTS.exact,
    };
  }
  if (distance === 1) {
    return {
      actualBucket,
      outcome: 'adjacent',
      pointsAwarded: PREDICTION_POINTS.adjacent,
    };
  }
  return {
    actualBucket,
    outcome: 'miss',
    pointsAwarded: PREDICTION_POINTS.miss,
  };
};
