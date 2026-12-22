import mongoose, { type HydratedDocument, type Model, Schema, type Types } from 'mongoose';

export type PredictionMarketType =
  'match_winner' | 'toss_winner' | 'next_over_runs' | 'next_ball_outcome' | 'top_scorer';

export type PredictionStatus = 'pending' | 'won' | 'lost' | 'void';

export interface IPrediction {
  match: Types.ObjectId;
  matchId: string;
  user: Types.ObjectId;
  marketType: PredictionMarketType;
  question: string;
  choice: string;
  targetSeq?: number;
  status: PredictionStatus;
  pointsAwarded: number;
  lockedAt?: Date;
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
      enum: ['pending', 'won', 'lost', 'void'],
      default: 'pending',
    },
    pointsAwarded: {
      type: Number,
      default: 0,
      min: 0,
    },
    lockedAt: {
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

export const PredictionModel: Model<IPrediction> =
  mongoose.models.Prediction || mongoose.model<IPrediction>('Prediction', predictionSchema);
