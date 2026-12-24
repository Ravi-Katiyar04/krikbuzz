import mongoose, { type HydratedDocument, type Model, Schema, type Types } from 'mongoose';
import {
  PREDICTION_BUCKETS,
  type PredictionBucket,
  type PredictionOutcome,
} from '../simulation/predictions.js';

export type PredictionMarketType =
  'match_winner' | 'toss_winner' | 'next_over_runs' | 'next_ball_outcome' | 'top_scorer';

export type PredictionStatus = 'pending' | 'locked' | 'scored' | 'won' | 'lost' | 'void';

export interface IPrediction {
  match: Types.ObjectId;
  matchId: string;
  user: Types.ObjectId;
  marketType: PredictionMarketType;
  cycleStartSeq: number;
  innings?: number;
  over?: number;
  bucket?: PredictionBucket;
  question: string;
  choice: string;
  targetSeq?: number;
  status: PredictionStatus;
  outcome?: PredictionOutcome;
  actualRuns?: number;
  actualBucket?: PredictionBucket;
  pointsAwarded: number;
  lockedAt?: Date;
  scoredAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type PredictionDocument = HydratedDocument<IPrediction>;

const predictionSchema = new Schema<IPrediction>(
  {
    match: {
      type: Schema.Types.ObjectId,
      ref: 'Match',
      required: true,
    },
    matchId: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    marketType: {
      type: String,
      enum: ['match_winner', 'toss_winner', 'next_over_runs', 'next_ball_outcome', 'top_scorer'],
      required: true,
    },
    cycleStartSeq: {
      type: Number,
      default: 0,
      min: 0,
      validate: Number.isInteger,
    },
    innings: {
      type: Number,
      min: 1,
      max: 4,
      validate: {
        validator: (value: number | undefined) => value === undefined || Number.isInteger(value),
        message: 'innings must be an integer',
      },
    },
    over: {
      type: Number,
      min: 0,
      validate: {
        validator: (value: number | undefined) => value === undefined || Number.isInteger(value),
        message: 'over must be a non-negative integer',
      },
    },
    bucket: {
      type: String,
      enum: PREDICTION_BUCKETS,
    },
    question: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    choice: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    targetSeq: {
      type: Number,
      min: 1,
      validate: {
        validator: (value: number | undefined) => value === undefined || Number.isInteger(value),
        message: 'targetSeq must be an integer',
      },
    },
    status: {
      type: String,
      enum: ['pending', 'locked', 'scored', 'won', 'lost', 'void'],
      default: 'pending',
    },
    outcome: {
      type: String,
      enum: ['exact', 'adjacent', 'miss'],
    },
    actualRuns: {
      type: Number,
      min: 0,
    },
    actualBucket: {
      type: String,
      enum: PREDICTION_BUCKETS,
    },
    pointsAwarded: {
      type: Number,
      default: 0,
      min: 0,
    },
    lockedAt: {
      type: Date,
    },
    scoredAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        ret.id = String(ret._id);
        delete ret._id;
        return ret;
      },
    },
  }
);

predictionSchema.index({ matchId: 1, user: 1, createdAt: -1 });
predictionSchema.index({ match: 1, marketType: 1, status: 1 });
predictionSchema.index({ user: 1, status: 1 });

// Enforce exactly one over prediction per fan per over per match cycle
predictionSchema.index(
  { matchId: 1, cycleStartSeq: 1, innings: 1, over: 1, user: 1, marketType: 1 },
  {
    unique: true,
    partialFilterExpression: { marketType: 'next_over_runs' },
  }
);

// Fast lookup for locking/scoring and match leaderboard aggregation
predictionSchema.index({ matchId: 1, cycleStartSeq: 1, innings: 1, over: 1, status: 1 });
predictionSchema.index({ matchId: 1, status: 1, pointsAwarded: -1 });

export const PredictionModel: Model<IPrediction> =
  mongoose.models.Prediction || mongoose.model<IPrediction>('Prediction', predictionSchema);
