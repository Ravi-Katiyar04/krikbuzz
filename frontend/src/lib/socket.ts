import { io, type Socket } from 'socket.io-client';
import { config } from './config';

export interface BallEventPayload {
  type: 'ball';
  seq: number;
  data: Record<string, unknown>;
}

export interface ReplayCompletePayload {
  type: 'replay_complete';
  matchId: string;
  since: number;
  lastSeq: number;
  replayedCount: number;
}

export interface SocketErrorPayload {
  type: 'error';
  code: string;
  message: string;
}

export interface PongPayload {
  type: 'pong';
  timestamp: number;
}

export type ConnectionStatus =
  'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';

export interface MatchSocketOptions {
  matchId: string;
  initialSince?: number;
  token?: string;
  url?: string;
  path?: string;
  onBall?: (event: BallEventPayload) => void;
  onReplayComplete?: (event: ReplayCompletePayload) => void;
  onStatusChange?: (status: ConnectionStatus) => void;
  onSeqChange?: (lastSeq: number) => void;
  onError?: (error: { code: string; message: string }) => void;
}

export interface MatchSocketClient {
  socket: Socket;
  getLastSeq: () => number;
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
    // Always resume from the latest sequence received so missed balls are replayed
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
    // Client-side duplicate and out-of-order guard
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
