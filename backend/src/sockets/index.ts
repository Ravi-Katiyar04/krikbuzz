import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { getRecentChatMessages } from '../services/chat.service.js';
import { createSocketAuthMiddleware } from './auth.js';
import { type MissedBallsFetcher, subscribeWithReplay } from './replay.js';
import {
  clearAllSubscribers,
  type KrikbuzzSocket,
  normalizeMatchId,
  normalizeSince,
  removeSocketFromAllRooms,
  unregisterSubscriber,
} from './roomRegistry.js';
import type { ClientToServerEvents, ServerToClientEvents } from './types.js';

export type KrikbuzzSocketServer = Server<ClientToServerEvents, ServerToClientEvents>;

export interface SocketServerOptions {
  path?: string;
  corsOrigins?: string[];
  requireAuth?: boolean;
  pingIntervalMs?: number;
  pingTimeoutMs?: number;
  replayFetcher?: MissedBallsFetcher;
}

const subscribeClientToMatch = (
  socket: KrikbuzzSocket,
  rawMatchId: unknown,
  rawSince: unknown,
  replayFetcher?: MissedBallsFetcher
): void => {
  const matchId = normalizeMatchId(rawMatchId);
  if (!matchId) {
    socket.emit('error_event', {
      type: 'error',
      code: 'INVALID_MATCH_ID',
      message: 'A valid matchId is required to subscribe',
    });
    return;
  }

  const since = normalizeSince(rawSince);
  if (since === null) {
    socket.emit('error_event', {
      type: 'error',
      code: 'INVALID_SINCE',
      message: 'Query parameter "since" must be a non-negative integer',
    });
    return;
  }

  void subscribeWithReplay(socket, matchId, since, { fetcher: replayFetcher });
};

export const initializeSocketServer = (
  httpServer: HttpServer,
  options: SocketServerOptions = {}
): KrikbuzzSocketServer => {
  const path = options.path ?? env.socketPath;
  const corsOrigins = options.corsOrigins ?? env.socketCorsOrigins;
  const requireAuth = options.requireAuth ?? env.socketRequireAuth;
  const pingInterval = options.pingIntervalMs ?? env.socketPingIntervalMs;
  const pingTimeout = options.pingTimeoutMs ?? env.socketPingTimeoutMs;

  const io: KrikbuzzSocketServer = new Server(httpServer, {
    path,
    pingInterval,
    pingTimeout,
    maxHttpBufferSize: 1_000_000,
    cors: {
      origin: corsOrigins,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  io.use(createSocketAuthMiddleware(requireAuth));

  io.on('connection', (socket) => {
    console.log(
      `[ws] Client connected: ${socket.id} (auth=${socket.data.auth?.authenticated ? 'jwt' : 'anon'})`
    );

    // Automatically subscribe if client provided ?matchId=<id>&since=<seq> in handshake
    if (socket.handshake.query.matchId !== undefined) {
      subscribeClientToMatch(
        socket,
        socket.handshake.query.matchId,
        socket.handshake.query.since,
        options.replayFetcher
      );
    }

    socket.on('subscribe', (payload) => {
      subscribeClientToMatch(socket, payload?.matchId, payload?.since, options.replayFetcher);
    });

    socket.on('unsubscribe', (payload) => {
      const matchId = normalizeMatchId(payload?.matchId);
      if (matchId) {
        unregisterSubscriber(socket, matchId);
        console.log(`[ws] Unsubscribed socket=${socket.id} from match="${matchId}"`);
      }
    });

    socket.on('get_chat_history', (payload) => {
      const matchId = normalizeMatchId(payload?.matchId);
      if (!matchId) {
        socket.emit('error_event', {
          type: 'error',
          code: 'INVALID_MATCH_ID',
          message: 'A valid matchId is required to fetch chat history',
        });
        return;
      }
      const limit =
        typeof payload?.limit === 'number' && Number.isInteger(payload.limit)
          ? Math.min(100, Math.max(1, payload.limit))
          : 50;
      const since =
        typeof payload?.since === 'string' && !Number.isNaN(Date.parse(payload.since))
          ? payload.since
          : undefined;

      void getRecentChatMessages(matchId, { limit, since })
        .then((history) => {
          socket.emit('chat_history', {
            type: 'chat_history',
            matchId: history.matchId,
            data: history.data,
          });
        })
        .catch(() => {
          socket.emit('error_event', {
            type: 'error',
            code: 'CHAT_HISTORY_FAILED',
            message: 'Failed to load chat history',
          });
        });
    });

    socket.on('ping_event', () => {
      socket.emit('pong_event', {
        type: 'pong',
        timestamp: Date.now(),
      });
    });

    socket.on('error', (error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[ws] Socket error (${socket.id}): ${message}`);
    });

    socket.on('disconnect', (reason) => {
      removeSocketFromAllRooms(socket.id);
      console.log(`[ws] Client disconnected: ${socket.id} (${reason})`);
    });
  });

  console.log(
    `[ws] Socket.IO server initialized at path="${path}" (requireAuth=${requireAuth}, pingInterval=${pingInterval}ms, pingTimeout=${pingTimeout}ms)`
  );

  return io;
};

export const closeSocketServer = async (io: KrikbuzzSocketServer): Promise<void> => {
  clearAllSubscribers();
  await new Promise<void>((resolve) => {
    io.close(() => resolve());
  });
  console.log('[ws] Socket.IO server closed gracefully');
};
