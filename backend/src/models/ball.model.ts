import mongoose, { type HydratedDocument, type Model, Schema, type Types } from 'mongoose';

export type ExtrasType = 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye' | 'penalty';
export type BallCommentarySource = 'placeholder' | 'gemini' | 'fallback';
export type WicketKind =
  'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped' | 'hit_wicket' | 'retired_out';

export interface BallRuns {
  batter: number;
  extras: number;
  total: number;
}

export interface WicketInfo {
  kind: WicketKind;
  playerOut: string;
  fielder?: string;
}

export interface ScoreSnapshot {
  runs: number;
  wickets: number;
  overs: string;
}

export interface IBall {
  match: Types.ObjectId;
  matchId: string;
  seq: number;
  innings: number;
  over: number;
  ballInOver: number;
  striker: string;
  nonStriker?: string;
  bowler: string;
  runs: BallRuns;
  extrasType: ExtrasType;
  isLegalDelivery: boolean;
  isWicket: boolean;
  wicket?: WicketInfo;
  commentary: string;
  commentarySource?: BallCommentarySource;
  commentaryGeneratedAt?: Date;
  scoreAfter: ScoreSnapshot;
  timestamp: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type BallDocument = HydratedDocument<IBall>;

const ballRunsSchema = new Schema<BallRuns>(
  {
    batter: { type: Number, required: true, min: 0, validate: Number.isInteger },
    extras: { type: Number, default: 0, min: 0, validate: Number.isInteger },
    total: {
      type: Number,
      required: true,
      min: 0,
      validate: [
        {
          validator: Number.isInteger,
          message: 'runs.total must be an integer',
        },
        {
          validator: function (this: BallRuns, value: number) {
            return value === this.batter + this.extras;
          },
          message: 'runs.total must equal runs.batter + runs.extras',
        },
      ],
    },
  },
  { _id: false }
);

const wicketSchema = new Schema<WicketInfo>(
  {
    kind: {
      type: String,
      enum: ['bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket', 'retired_out'],
      required: true,
    },
    playerOut: { type: String, required: true, trim: true },
    fielder: { type: String, trim: true },
  },
  { _id: false }
);

const scoreSnapshotSchema = new Schema<ScoreSnapshot>(
  {
    runs: { type: Number, required: true, min: 0, validate: Number.isInteger },
    wickets: { type: Number, required: true, min: 0, max: 10, validate: Number.isInteger },
    overs: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const ballSchema = new Schema<IBall>(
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
    seq: {
      type: Number,
      required: [true, 'Ball sequence number (seq) is required'],
      min: [1, 'Ball sequence number must be at least 1'],
      validate: {
        validator: Number.isInteger,
        message: 'Ball sequence number must be an integer',
      },
    },
    innings: {
      type: Number,
      required: true,
      min: 1,
      max: 4,
      validate: Number.isInteger,
    },
    over: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isInteger,
    },
    ballInOver: {
      type: Number,
      required: true,
      min: 1,
      max: 6,
      validate: Number.isInteger,
    },
    striker: { type: String, required: true, trim: true },
    nonStriker: { type: String, trim: true },
    bowler: { type: String, required: true, trim: true },
    runs: {
      type: ballRunsSchema,
      required: true,
    },
    extrasType: {
      type: String,
      enum: ['none', 'wide', 'no_ball', 'bye', 'leg_bye', 'penalty'],
      default: 'none',
    },
    isLegalDelivery: {
      type: Boolean,
      default: true,
    },
    isWicket: {
      type: Boolean,
      default: false,
    },
    wicket: {
      type: wicketSchema,
      validate: {
        validator: function (this: IBall, value: WicketInfo | undefined) {
          return !this.isWicket || value !== undefined;
        },
        message: 'wicket details are required when isWicket is true',
      },
    },
    commentary: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    commentarySource: {
      type: String,
      enum: ['placeholder', 'gemini', 'fallback'],
      default: 'placeholder',
    },
    commentaryGeneratedAt: {
      type: Date,
    },
    scoreAfter: {
      type: scoreSnapshotSchema,
      required: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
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

ballSchema.pre('validate', function (next) {
  if (this.isWicket && !this.wicket) {
    this.invalidate('wicket', 'wicket details are required when isWicket is true');
  }
  next();
});

// Enforce unique, monotonically ordered sequence numbers per match
ballSchema.index({ match: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, innings: 1, over: 1, ballInOver: 1 });

export const BallModel: Model<IBall> =
  mongoose.models.Ball || mongoose.model<IBall>('Ball', ballSchema);
