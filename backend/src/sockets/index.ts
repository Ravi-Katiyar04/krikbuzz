import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import type { ClientToServerEvents, ServerToClientEvents } from './types.js';

export type KrikbuzzSocketServer = Server<ClientToServerEvents, ServerToClientEvents>;

export interface SocketServerOptions {
  path?: string;
  corsOrigins?: string[];
  requireAuth?: boolean;
  pingIntervalMs?: number;
  pingTimeoutMs?: number;
}

export const initializeSocketServer = (
  httpServer: HttpServer,
  options: SocketServerOptions = {}
): KrikbuzzSocketServer => {
  const path = options.path ?? env.socketPath;
  const corsOrigins = options.corsOrigins ?? env.socketCorsOrigins;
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

  io.on('connection', (socket) => {
    console.log(`[ws] Client connected: ${socket.id} (path=${path})`);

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
      console.log(`[ws] Client disconnected: ${socket.id} (${reason})`);
    });
  });

  console.log(
    `[ws] Socket.IO server initialized at path="${path}" (pingInterval=${pingInterval}ms, pingTimeout=${pingTimeout}ms)`
  );

  return io;
};

export const closeSocketServer = async (io: KrikbuzzSocketServer): Promise<void> => {
  await new Promise<void>((resolve) => {
    io.close(() => resolve());
  });
  console.log('[ws] Socket.IO server closed gracefully');
};
