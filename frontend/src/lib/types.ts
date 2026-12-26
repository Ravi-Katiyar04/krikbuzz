export type UserRole = 'fan' | 'admin';

export interface UserStats {
  totalPredictions: number;
  correctPredictions: number;
  points: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  handle: string;
  role: UserRole;
  avatarUrl?: string;
  stats: UserStats;
  createdAt: string;
  updatedAt: string;
}

export type MatchFormat = 'T20' | 'ODI' | 'TEST';
export type MatchStatus = 'upcoming' | 'live' | 'completed' | 'abandoned';
export type ExtrasType = 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye' | 'penalty';
export type PredictionBucket = '0-5' | '6-10' | '11+';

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

export interface Match {
  id: string;
  matchId: string;
  title: string;
  series?: string;
  format: MatchFormat;
  status: MatchStatus;
  venue: {
    name: string;
    city: string;
    country: string;
  };
  startTime: string;
  toss?: {
    winnerCode: string;
    decision: 'bat' | 'bowl';
  };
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
  simulationState?: {
    isRunning: boolean;
    intervalMs: number;
  };
  isDemo: boolean;
}

export interface Ball {
  id: string;
  match: string;
  matchId: string;
  seq: number;
  innings: number;
  over: number;
  ballInOver: number;
  striker: string;
  nonStriker?: string;
  bowler: string;
  runs: {
    batter: number;
    extras: number;
    total: number;
  };
  extrasType: ExtrasType;
  isLegalDelivery: boolean;
  isWicket: boolean;
  wicket?: {
    kind: string;
    playerOut: string;
    fielder?: string;
  };
  commentary: string;
  commentarySource?: 'placeholder' | 'gemini' | 'fallback';
  scoreAfter: {
    runs: number;
    wickets: number;
    overs: string;
  };
  timestamp: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface MatchListResponse {
  data: Match[];
  pagination: PaginationMeta;
}

export interface BallListResponse {
  matchId: string;
  since: number;
  latestSeq: number;
  data: Ball[];
  pagination: PaginationMeta;
}

export interface Prediction {
  id: string;
  matchId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status: 'pending' | 'locked' | 'scored' | 'won' | 'lost' | 'void';
  outcome?: 'exact' | 'adjacent' | 'miss';
  actualRuns?: number;
  actualBucket?: PredictionBucket;
  pointsAwarded: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  handle: string;
  totalPoints: number;
  totalPredictions: number;
  exactHits: number;
  adjacentHits: number;
  accuracy: number;
}

export interface LeaderboardResponse {
  matchId: string;
  data: LeaderboardEntry[];
  pagination: PaginationMeta;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  username: string;
  handle?: string;
  text: string;
  isPinned: boolean;
  timestamp: string;
}

export interface AskMatchResponse {
  answer: string;
  matchId: string;
  source: 'gemini' | 'fallback';
  grounded: boolean;
  cached?: boolean;
}

export interface SimulateResponse {
  action: 'start' | 'stop' | 'restart';
  matchId: string;
  isRunning: boolean;
  intervalMs: number;
  lastBallSeq: number;
  cycleStartSeq: number;
  status: MatchStatus;
  currentInnings: number;
  target?: number;
  result?: string;
  score: Match['score'];
}
