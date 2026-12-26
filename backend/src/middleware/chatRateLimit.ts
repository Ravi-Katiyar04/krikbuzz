import type { NextFunction, Response } from 'express';
import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';
import type { AuthenticatedRequest } from './auth.js';

interface UserWindowEntry {
  timestamps: number[];
}

const userWindows = new Map<string, UserWindowEntry>();
let lastPruneAt = Date.now();

const pruneIdleEntries = (now: number, windowMs: number): void => {
  // Run periodic sweep at most once per window to keep memory bounded
  if (now - lastPruneAt < windowMs) {
    return;
  }
  lastPruneAt = now;
  const cutoff = now - windowMs;
  for (const [key, entry] of userWindows.entries()) {
    const active = entry.timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      userWindows.delete(key);
    } else {
      entry.timestamps = active;
    }
  }
};

export interface ChatRateLimitOptions {
  maxMessages?: number;
  windowMs?: number;
}

export const createChatRateLimiter = (options: ChatRateLimitOptions = {}) => {
  const maxMessages = options.maxMessages ?? env.chatRateLimitMax;
  const windowMs = options.windowMs ?? env.chatRateLimitWindowMs;

  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const userId = req.auth?.userId;
    if (!userId) {
      next(ApiError.unauthorized('Authentication required', 'TOKEN_MISSING'));
      return;
    }

    const now = Date.now();
    const cutoff = now - windowMs;
    pruneIdleEntries(now, windowMs);

    const existing = userWindows.get(userId);
    const activeTimestamps = existing ? existing.timestamps.filter((ts) => ts > cutoff) : [];

    if (activeTimestamps.length >= maxMessages) {
      const oldest = activeTimestamps[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(
        ApiError.tooManyRequests(
          `Rate limit exceeded: maximum ${maxMessages} messages every ${Math.round(windowMs / 1000)} seconds`
        )
      );
      return;
    }

    activeTimestamps.push(now);
    userWindows.set(userId, { timestamps: activeTimestamps });
    next();
  };
};

export const chatRateLimit = createChatRateLimiter();

export const resetChatRateLimiter = (): void => {
  userWindows.clear();
  lastPruneAt = Date.now();
};
