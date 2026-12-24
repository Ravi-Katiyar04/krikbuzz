import mongoose from 'mongoose';
import { BallModel, type IPrediction, PredictionModel } from '../models/index.js';
import type { PredictionBucket, PredictionOutcome } from '../simulation/predictions.js';
import {
  broadcastPredictionStatusAsync,
  broadcastPredictionUpdateAsync,
} from '../sockets/broadcaster.js';
import { ApiError } from '../utils/apiError.js';
import type { SubmitPredictionBody } from '../validators/prediction.validator.js';
import { assertDatabaseReady, getMatchById } from './match.service.js';

export interface SerializedPrediction {
  id: string;
  match: string;
  matchId: string;
  user: string;
  marketType: IPrediction['marketType'];
  cycleStartSeq: number;
  innings?: number;
  over?: number;
  bucket?: PredictionBucket;
  question: string;
  choice: string;
  status: IPrediction['status'];
  outcome?: PredictionOutcome;
  actualRuns?: number;
  actualBucket?: PredictionBucket;
  pointsAwarded: number;
  lockedAt?: Date;
  scoredAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const serializePrediction = (doc: IPrediction & { _id: unknown }): SerializedPrediction => {
  const { _id, match, user, ...rest } = doc;
  return {
    id: String(_id),
    match: String(match),
    user: String(user),
    ...rest,
  };
};

const emitOverBucketSummary = async (
  matchId: string,
  cycleStartSeq: number,
  innings: number,
  over: number
): Promise<void> => {
  try {
    const counts = await PredictionModel.aggregate<{ _id: PredictionBucket; count: number }>([
      {
        $match: {
          matchId,
          cycleStartSeq,
          innings,
          over,
          marketType: 'next_over_runs',
        },
      },
      {
        $group: {
          _id: '$bucket',
          count: { $sum: 1 },
        },
      },
    ]);

    const bucketCounts: Record<PredictionBucket, number> = {
      '0-5': 0,
      '6-10': 0,
      '11+': 0,
    };
    let totalPredictions = 0;

    for (const row of counts) {
      if (row._id in bucketCounts) {
        bucketCounts[row._id] = row.count;
        totalPredictions += row.count;
      }
    }

    broadcastPredictionUpdateAsync(matchId, {
      type: 'prediction_update',
      matchId,
      innings,
      over,
      totalPredictions,
      bucketCounts,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[pred] Failed to broadcast prediction_update for "${matchId}": ${message}`);
  }
};

export const submitOverPrediction = async (
  matchIdentifier: string,
  userId: string,
  input: SubmitPredictionBody
): Promise<SerializedPrediction> => {
  assertDatabaseReady();

  if (!mongoose.isValidObjectId(userId)) {
    throw ApiError.unauthorized('Invalid user identifier in token', 'INVALID_TOKEN');
  }

  const match = await getMatchById(matchIdentifier);

  // Server-side match state checks (never trust client timestamps)
  if (match.status !== 'live') {
    throw new ApiError(
      409,
      `Predictions are closed because match '${match.matchId}' is ${match.status}`,
      {
        code: 'MATCH_NOT_LIVE',
      }
    );
  }

  if (input.innings < match.currentInnings) {
    throw new ApiError(409, `Innings ${input.innings} has already finished`, {
      code: 'INNINGS_FINISHED',
    });
  }

  const maxOvers = match.maxOvers ?? 20;
  if (input.over >= maxOvers) {
    throw ApiError.badRequest(`Over ${input.over} exceeds the match limit of ${maxOvers} over(s)`);
  }

  const cycleStartSeq = match.cycleStartSeq ?? 0;

  // Check if the target over has already started (either by legal ball count OR any persisted ball including wide/no-ball)
  if (input.innings === match.currentInnings) {
    const sideKey = input.innings === 1 ? 'home' : 'away';
    const currentBalls = match.score[sideKey]?.balls ?? 0;
    if (currentBalls > input.over * 6) {
      throw new ApiError(
        409,
        `Over ${input.over} has already started and is locked for predictions`,
        {
          code: 'OVER_LOCKED',
        }
      );
    }
  }

  const overAlreadyStarted = await BallModel.exists({
    matchId: match.matchId,
    seq: { $gt: cycleStartSeq },
    innings: input.innings,
    over: input.over,
  });

  if (overAlreadyStarted) {
    throw new ApiError(
      409,
      `Over ${input.over} has already started and is locked for predictions`,
      {
        code: 'OVER_LOCKED',
      }
    );
  }

  // Prevent duplicate predictions per fan per over per match cycle
  const existingPrediction = await PredictionModel.exists({
    matchId: match.matchId,
    cycleStartSeq,
    innings: input.innings,
    over: input.over,
    user: new mongoose.Types.ObjectId(userId),
    marketType: 'next_over_runs',
  });

  if (existingPrediction) {
    throw new ApiError(
      409,
      `You have already submitted a prediction for innings ${input.innings}, over ${input.over}`,
      { code: 'DUPLICATE_PREDICTION' }
    );
  }

  try {
    const created = await PredictionModel.create({
      match: new mongoose.Types.ObjectId(match.id),
      matchId: match.matchId,
      user: new mongoose.Types.ObjectId(userId),
      marketType: 'next_over_runs',
      cycleStartSeq,
      innings: input.innings,
      over: input.over,
      bucket: input.bucket,
      question: `How many runs will be scored in innings ${input.innings}, over ${input.over}?`,
      choice: input.bucket,
      status: 'pending',
    });

    const rawObj = (typeof created.toObject === 'function'
      ? created.toObject()
      : created) as unknown as IPrediction & { _id: unknown };

    const serialized = serializePrediction(rawObj);

    // Non-blocking aggregated bucket summary broadcast
    void emitOverBucketSummary(match.matchId, cycleStartSeq, input.innings, input.over);

    return serialized;
  } catch (error) {
    const mongoError = error as { code?: number };
    if (mongoError.code === 11000) {
      throw new ApiError(
        409,
        `You have already submitted a prediction for innings ${input.innings}, over ${input.over}`,
        { code: 'DUPLICATE_PREDICTION' }
      );
    }
    throw error;
  }
};

export const lockPredictionsForOver = async (
  matchId: string,
  cycleStartSeq: number,
  innings: number,
  over: number
): Promise<number> => {
  const normalizedMatchId = matchId.toLowerCase();
  const result = await PredictionModel.updateMany(
    {
      matchId: normalizedMatchId,
      cycleStartSeq,
      innings,
      over,
      marketType: 'next_over_runs',
      status: 'pending',
    },
    {
      $set: {
        status: 'locked',
        lockedAt: new Date(),
      },
    }
  );

  const modifiedCount = result.modifiedCount ?? 0;
  if (modifiedCount > 0) {
    console.log(
      `[pred] Locked ${modifiedCount} prediction(s) for "${normalizedMatchId}" innings=${innings} over=${over}`
    );
    broadcastPredictionStatusAsync(normalizedMatchId, {
      type: 'prediction_status',
      matchId: normalizedMatchId,
      innings,
      over,
      status: 'locked',
      affectedCount: modifiedCount,
    });
  }

  return modifiedCount;
};
