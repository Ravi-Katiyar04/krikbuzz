import type { UserRole } from '../models/index.js';
import type { SerializedBall } from '../services/ball.service.js';
import type { SerializedChatMessage } from '../services/chat.service.js';
import type { PredictionBucket } from '../simulation/predictions.js';

export interface BallEventMessage {
  type: 'ball';
  seq: number;
  data: SerializedBall;
}

export interface PredictionUpdateMessage {
  type: 'prediction_update';
  matchId: string;
  innings: number;
  over: number;
  totalPredictions: number;
  bucketCounts: Record<PredictionBucket, number>;
}

export interface PredictionStatusMessage {
  type: 'prediction_status';
  matchId: string;
  innings: number;
  over: number;
  status: 'locked' | 'scored';
  affectedCount: number;
  actualRuns?: number;
  actualBucket?: PredictionBucket;
}

export interface LeaderboardEventEntry {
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

export interface LeaderboardEventMessage {
  type: 'leaderboard';
  matchId: string;
  data: LeaderboardEventEntry[];
  updatedAt: string;
}

export interface ChatMessageEventMessage {
  type: 'chat_message';
  matchId: string;
  data: SerializedChatMessage;
}

export interface ChatHistoryEventMessage {
  type: 'chat_history';
  matchId: string;
  data: SerializedChatMessage[];
}

export interface CommentaryUpdateEventMessage {
  type: 'commentary_update';
  matchId: string;
  seq: number;
  commentary: string;
  source: 'gemini' | 'fallback';
}

export interface ReplayCompleteMessage {
  type: 'replay_complete';
  matchId: string;
  since: number;
  lastSeq: number;
  replayedCount: number;
}

export interface SocketErrorMessage {
  type: 'error';
  code: string;
  message: string;
}

export interface SocketPongMessage {
  type: 'pong';
  timestamp: number;
}

export interface SocketAuthData {
  userId?: string;
  role?: UserRole;
  authenticated: boolean;
}

export interface SubscribePayload {
  matchId: string;
  since?: number;
}

export interface ServerToClientEvents {
  ball: (message: BallEventMessage) => void;
  replay_complete: (message: ReplayCompleteMessage) => void;
  prediction_update: (message: PredictionUpdateMessage) => void;
  prediction_status: (message: PredictionStatusMessage) => void;
  leaderboard: (message: LeaderboardEventMessage) => void;
  chat_message: (message: ChatMessageEventMessage) => void;
  chat_history: (message: ChatHistoryEventMessage) => void;
  commentary_update: (message: CommentaryUpdateEventMessage) => void;
  error_event: (message: SocketErrorMessage) => void;
  pong_event: (message: SocketPongMessage) => void;
}

export interface ClientToServerEvents {
  subscribe: (payload: SubscribePayload) => void;
  unsubscribe: (payload: { matchId: string }) => void;
  get_chat_history: (payload: { matchId: string; since?: string; limit?: number }) => void;
  ping_event: () => void;
}
