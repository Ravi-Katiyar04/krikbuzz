import mongoose, { type HydratedDocument, type Model, Schema } from 'mongoose';

export type MatchFormat = 'T20' | 'ODI' | 'TEST';
export type MatchStatus = 'upcoming' | 'live' | 'completed' | 'abandoned';
export type TossDecision = 'bat' | 'bowl';

export interface TeamInfo {
  name: string;
  shortName: string;
  color?: string;
}

export interface ExtrasBreakdown {
  wide: number;
  noBall: number;
  bye: number;
  legBye: number;
  penalty: number;
}

export interface InningsScore {
  runs: number;
  wickets: number;
  overs: string;
  balls: number;
  runRate: number;
  extras: number;
  extrasBreakdown: ExtrasBreakdown;
}

export interface PlayerBattingStat {
  name: string;
  innings: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal?: string;
}

export interface PlayerBowlingStat {
  name: string;
  innings: number;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economy: number;
}

export interface SimulationState {
  isRunning: boolean;
  intervalMs: number;
  startedAt?: Date;
  stoppedAt?: Date;
  lockOwner?: string;
  lockExpiresAt?: Date;
}

export interface VenueInfo {
  name: string;
  city: string;
  country: string;
}

export interface TossInfo {
  winnerCode: string;
  decision: TossDecision;
}

export interface IMatch {
  matchId: string;
  title: string;
  series?: string;
  format: MatchFormat;
  status: MatchStatus;
  venue: VenueInfo;
  startTime: Date;
  toss?: TossInfo;
  teams: {
    home: TeamInfo;
    away: TeamInfo;
  };
  currentInnings: number;
  maxOvers: number;
  target?: number;
  score: {
    home: InningsScore;
    away: InningsScore;
  };
  battingStats: PlayerBattingStat[];
  bowlingStats: PlayerBowlingStat[];
  result?: string;
  lastBallSeq: number;
  cycleStartSeq: number;
  simulationState: SimulationState;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type MatchDocument = HydratedDocument<IMatch>;

const teamInfoSchema = new Schema<TeamInfo>(
  {
    name: { type: String, required: true, trim: true },
    shortName: { type: String, required: true, trim: true, uppercase: true, maxlength: 6 },
    color: { type: String, trim: true },
  },
  { _id: false }
);

const extrasBreakdownSchema = new Schema<ExtrasBreakdown>(
  {
    wide: { type: Number, default: 0, min: 0 },
    noBall: { type: Number, default: 0, min: 0 },
    bye: { type: Number, default: 0, min: 0 },
    legBye: { type: Number, default: 0, min: 0 },
    penalty: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const inningsScoreSchema = new Schema<InningsScore>(
  {
    runs: { type: Number, default: 0, min: 0 },
    wickets: { type: Number, default: 0, min: 0, max: 10 },
    overs: { type: String, default: '0.0', trim: true },
    balls: { type: Number, default: 0, min: 0 },
    runRate: { type: Number, default: 0, min: 0 },
    extras: { type: Number, default: 0, min: 0 },
    extrasBreakdown: { type: extrasBreakdownSchema, default: () => ({}) },
  },
  { _id: false }
);

const playerBattingStatSchema = new Schema<PlayerBattingStat>(
  {
    name: { type: String, required: true, trim: true },
    innings: { type: Number, required: true, min: 1, max: 4 },
    runs: { type: Number, default: 0, min: 0 },
    balls: { type: Number, default: 0, min: 0 },
    fours: { type: Number, default: 0, min: 0 },
    sixes: { type: Number, default: 0, min: 0 },
    strikeRate: { type: Number, default: 0, min: 0 },
    isOut: { type: Boolean, default: false },
    dismissal: { type: String, trim: true },
  },
  { _id: false }
);

const playerBowlingStatSchema = new Schema<PlayerBowlingStat>(
  {
    name: { type: String, required: true, trim: true },
    innings: { type: Number, required: true, min: 1, max: 4 },
    legalBalls: { type: Number, default: 0, min: 0 },
    overs: { type: String, default: '0.0', trim: true },
    runsConceded: { type: Number, default: 0, min: 0 },
    wickets: { type: Number, default: 0, min: 0, max: 10 },
    wides: { type: Number, default: 0, min: 0 },
    noBalls: { type: Number, default: 0, min: 0 },
    economy: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const simulationStateSchema = new Schema<SimulationState>(
  {
    isRunning: { type: Boolean, default: false },
    intervalMs: { type: Number, default: 3000, min: 500, max: 60000 },
    startedAt: { type: Date },
    stoppedAt: { type: Date },
    lockOwner: { type: String, trim: true },
    lockExpiresAt: { type: Date },
  },
  { _id: false }
);

const venueSchema = new Schema<VenueInfo>(
  {
    name: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    country: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const tossSchema = new Schema<TossInfo>(
  {
    winnerCode: { type: String, required: true, trim: true, uppercase: true },
    decision: { type: String, enum: ['bat', 'bowl'], required: true },
  },
  { _id: false }
);

const matchSchema = new Schema<IMatch>(
  {
    matchId: {
      type: String,
      required: [true, 'matchId is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[a-z0-9-]+$/, 'matchId may only contain lowercase letters, numbers, and hyphens'],
    },
    title: {
      type: String,
      required: [true, 'Match title is required'],
      trim: true,
      maxlength: 140,
    },
    series: {
      type: String,
      trim: true,
    },
    format: {
      type: String,
      enum: ['T20', 'ODI', 'TEST'],
      required: true,
    },
    status: {
      type: String,
      enum: ['upcoming', 'live', 'completed', 'abandoned'],
      default: 'upcoming',
    },
    venue: {
      type: venueSchema,
      required: true,
    },
    startTime: {
      type: Date,
      required: true,
    },
    toss: {
      type: tossSchema,
    },
    teams: {
      home: { type: teamInfoSchema, required: true },
      away: { type: teamInfoSchema, required: true },
    },
    currentInnings: {
      type: Number,
      default: 1,
      min: 1,
      max: 4,
    },
    maxOvers: {
      type: Number,
      default: 20,
      min: 1,
      max: 50,
    },
    target: {
      type: Number,
      min: 1,
    },
    score: {
      home: { type: inningsScoreSchema, default: () => ({}) },
      away: { type: inningsScoreSchema, default: () => ({}) },
    },
    battingStats: {
      type: [playerBattingStatSchema],
      default: () => [],
    },
    bowlingStats: {
      type: [playerBowlingStatSchema],
      default: () => [],
    },
    result: {
      type: String,
      trim: true,
    },
    lastBallSeq: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'lastBallSeq must be an integer',
      },
    },
    cycleStartSeq: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'cycleStartSeq must be an integer',
      },
    },
    simulationState: {
      type: simulationStateSchema,
      default: () => ({}),
    },
    isDemo: {
      type: Boolean,
      default: false,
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

matchSchema.index({ status: 1, startTime: -1 });
matchSchema.index({ format: 1, status: 1 });
matchSchema.index({ isDemo: 1 });

export const MatchModel: Model<IMatch> =
  mongoose.models.Match || mongoose.model<IMatch>('Match', matchSchema);
