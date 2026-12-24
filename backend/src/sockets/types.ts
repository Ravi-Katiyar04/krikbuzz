import type { UserRole } from '../models/index.js';
import type { SerializedBall } from '../services/ball.service.js';

export interface BallEventMessage {
  type: 'ball';
  seq: number;
  data: SerializedBall;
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
  error_event: (message: SocketErrorMessage) => void;
  pong_event: (message: SocketPongMessage) => void;
}

export interface ClientToServerEvents {
  subscribe: (payload: SubscribePayload) => void;
  unsubscribe: (payload: { matchId: string }) => void;
  ping_event: () => void;
}
