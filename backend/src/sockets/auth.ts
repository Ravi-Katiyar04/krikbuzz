import type { Socket } from 'socket.io';
import { ApiError } from '../utils/apiError.js';
import { verifyAccessToken } from '../utils/jwt.js';
import type { SocketAuthData } from './types.js';

const normalizeToken = (raw: unknown): string | null => {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.startsWith('Bearer ') ? trimmed.slice(7).trim() : trimmed;
};

export const extractSocketToken = (socket: Socket): string | null => {
  const fromAuth = normalizeToken(socket.handshake.auth?.token);
  if (fromAuth) {
    return fromAuth;
  }

  const fromHeader = normalizeToken(socket.handshake.headers.authorization);
  if (fromHeader) {
    return fromHeader;
  }

  const fromQuery = normalizeToken(socket.handshake.query.token);
  if (fromQuery) {
    return fromQuery;
  }

  return null;
};

export const createSocketAuthMiddleware = (requireAuth: boolean) => {
  return (socket: Socket, next: (err?: Error) => void): void => {
    const token = extractSocketToken(socket);

    if (!token) {
      if (requireAuth) {
        const err = new Error('TOKEN_MISSING: Authentication token is required');
        (err as Error & { data?: Record<string, string> }).data = {
          code: 'TOKEN_MISSING',
          message: 'Authentication token is required',
        };
        next(err);
        return;
      }

      socket.data.auth = { authenticated: false } satisfies SocketAuthData;
      next();
      return;
    }

    try {
      const payload = verifyAccessToken(token);
      socket.data.auth = {
        userId: payload.userId,
        role: payload.role,
        authenticated: true,
      } satisfies SocketAuthData;
      next();
    } catch (error) {
      const apiErr = error instanceof ApiError ? error : ApiError.unauthorized('Invalid token');
      const err = new Error(`${apiErr.code}: ${apiErr.message}`);
      (err as Error & { data?: Record<string, string> }).data = {
        code: apiErr.code,
        message: apiErr.message,
      };
      next(err);
    }
  };
};
