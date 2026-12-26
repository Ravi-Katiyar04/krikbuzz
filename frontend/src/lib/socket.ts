import { io, type Socket } from 'socket.io-client';
import { config } from './config';
import type { Ball, ChatMessage, LeaderboardEntry, PredictionBucket } from './types';

export interface BallEventPayload {
  type: 'ball';
  seq: number;
  data: Ball;
}

export interface ReplayCompletePayload {
  type: 'replay_complete';
  matchId: string;
  since: number;
  lastSeq: number;
  replayedCount: number;
}

export interface CommentaryUpdatePayload {
  type: 'commentary_update';
  matchId: string;
  seq: number;
  commentary: string;
  source: 'gemini' | 'fallback';
}

export interface PredictionUpdatePayload {
  type: 'prediction_update';
  matchId: string;
  innings: number;
  over: number;
  totalPredictions: number;
  bucketCounts: Record<PredictionBucket, number>;
}

export interface PredictionStatusPayload {
  type: 'prediction_status';
  matchId: string;
  innings: number;
  over: number;
  status: 'locked' | 'scored';
  affectedCount: number;
  actualRuns?: number;
  actualBucket?: PredictionBucket;
}

export interface LeaderboardEventPayload {
  type: 'leaderboard';
  matchId: string;
  data: LeaderboardEntry[];
  updatedAt: string;
}

export interface ChatMessageEventPayload {
  type: 'chat_message';
  matchId: string;
  data: ChatMessage;
}

export interface ChatHistoryEventPayload {
  type: 'chat_history';
  matchId: string;
  data: ChatMessage[];
}

export interface SocketErrorPayload {
  type: 'error';
  code: string;
  message: string;
}

export type ConnectionStatus =
  'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';

export interface MatchSocketOptions {
  matchId: string;
  initialSince?: number;
  token?: string | null;
  url?: string;
  path?: string;
  onBall?: (event: BallEventPayload) => void;
  onReplayComplete?: (event: ReplayCompletePayload) => void;
  onCommentaryUpdate?: (event: CommentaryUpdatePayload) => void;
  onPredictionUpdate?: (event: PredictionUpdatePayload) => void;
  onPredictionStatus?: (event: PredictionStatusPayload) => void;
  onLeaderboard?: (event: LeaderboardEventPayload) => void;
  onChatMessage?: (event: ChatMessageEventPayload) => void;
  onChatHistory?: (event: ChatHistoryEventPayload) => void;
  onStatusChange?: (status: ConnectionStatus) => void;
  onSeqChange?: (lastSeq: number) => void;
  onError?: (error: { code: string; message: string }) => void;
}

export interface MatchSocketClient {
  socket: Socket;
  getLastSeq: () => number;
  requestChatHistory: (since?: string, limit?: number) => void;
  ping: () => void;
  disconnect: () => void;
}

let socketInstance: Socket | null = null;

export const getSocket = (): Socket => {
  if (!socketInstance) {
    socketInstance = io(config.socketUrl, {
      path: '/ws',
      autoConnect: false,
      withCredentials: true,
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 5000,
    });
  }
  return socketInstance;
};

export const createMatchSocketClient = (options: MatchSocketOptions): MatchSocketClient => {
  let lastSeq = Math.max(0, Math.floor(options.initialSince ?? 0));
  const socketUrl = options.url ?? config.socketUrl;
  const socketPath = options.path ?? '/ws';

  const socket = io(socketUrl, {
    path: socketPath,
    withCredentials: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
    transports: ['websocket', 'polling'],
    query: {
      matchId: options.matchId,
      since: String(lastSeq),
    },
    ...(options.token ? { auth: { token: options.token } } : {}),
  });

  options.onStatusChange?.('connecting');

  socket.on('connect', () => {
    options.onStatusChange?.('connected');
  });

  socket.io.on('reconnect_attempt', () => {
    socket.io.opts.query = {
      matchId: options.matchId,
      since: String(lastSeq),
    };
    options.onStatusChange?.('reconnecting');
  });

  socket.on('ball', (event: BallEventPayload) => {
    if (!event || event.type !== 'ball' || !Number.isInteger(event.seq)) {
      return;
    }
    if (event.seq <= lastSeq) {
      return;
    }
    lastSeq = event.seq;
    options.onSeqChange?.(lastSeq);
    options.onBall?.(event);
  });

  socket.on('replay_complete', (payload: ReplayCompletePayload) => {
    if (payload.lastSeq > lastSeq) {
      lastSeq = payload.lastSeq;
      options.onSeqChange?.(lastSeq);
    }
    options.onReplayComplete?.(payload);
  });

  socket.on('commentary_update', (payload: CommentaryUpdatePayload) => {
    options.onCommentaryUpdate?.(payload);
  });

  socket.on('prediction_update', (payload: PredictionUpdatePayload) => {
    options.onPredictionUpdate?.(payload);
  });

  socket.on('prediction_status', (payload: PredictionStatusPayload) => {
    options.onPredictionStatus?.(payload);
  });

  socket.on('leaderboard', (payload: LeaderboardEventPayload) => {
    options.onLeaderboard?.(payload);
  });

  socket.on('chat_message', (payload: ChatMessageEventPayload) => {
    options.onChatMessage?.(payload);
  });

  socket.on('chat_history', (payload: ChatHistoryEventPayload) => {
    options.onChatHistory?.(payload);
  });

  socket.on('error_event', (err: SocketErrorPayload) => {
    options.onError?.({ code: err.code, message: err.message });
  });

  socket.on('connect_error', (err: Error) => {
    options.onStatusChange?.('error');
    options.onError?.({ code: 'CONNECT_ERROR', message: err.message });
  });

  socket.on('disconnect', () => {
    options.onStatusChange?.('disconnected');
  });

  return {
    socket,
    getLastSeq: () => lastSeq,
    requestChatHistory: (since?: string, limit = 50) => {
      if (socket.connected) {
        socket.emit('get_chat_history', { matchId: options.matchId, since, limit });
      }
    },
    ping: () => {
      if (socket.connected) {
        socket.emit('ping_event');
      }
    },
    disconnect: () => {
      socket.removeAllListeners();
      socket.disconnect();
    },
  };
};
