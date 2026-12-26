import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/apiError.js';

interface WindowBucket {
  timestamps: number[];
}

export interface SlidingWindowRateLimiterOptions {
  maxRequests: number;
  windowMs: number;
  keyPrefix: string;
  skip?: (req: Request) => boolean;
  keyGenerator?: (req: Request) => string;
  message?: string;
}

export interface RateLimiterController {
  middleware: (req: Request, res: Response, next: NextFunction) => void;
  reset: () => void;
}

const getClientKey = (req: Request): string => {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0]?.trim() || req.ip || 'unknown';
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
};

export const createSlidingWindowRateLimiter = (
  options: SlidingWindowRateLimiterOptions
): RateLimiterController => {
  const buckets = new Map<string, WindowBucket>();
  let lastPruneAt = Date.now();

  const prune = (now: number): void => {
    if (now - lastPruneAt < options.windowMs) {
      return;
    }
    lastPruneAt = now;
    const cutoff = now - options.windowMs;
    for (const [key, bucket] of buckets.entries()) {
      const active = bucket.timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        buckets.delete(key);
      } else {
        bucket.timestamps = active;
      }
    }
  };

  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    if (options.skip?.(req)) {
      next();
      return;
    }

    const now = Date.now();
    const cutoff = now - options.windowMs;
    prune(now);

    const identifier = options.keyGenerator ? options.keyGenerator(req) : getClientKey(req);
    const bucketKey = `${options.keyPrefix}:${identifier}`;
    const existing = buckets.get(bucketKey);
    const active = existing ? existing.timestamps.filter((ts) => ts > cutoff) : [];

    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    const remaining = Math.max(0, options.maxRequests - active.length);

    if (active.length >= options.maxRequests) {
      const oldest = active[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(
        ApiError.tooManyRequests(options.message ?? 'Too many requests, please try again shortly.')
      );
      return;
    }

    active.push(now);
    buckets.set(bucketKey, { timestamps: active });
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, remaining - 1)));
    next();
  };

  return {
    middleware,
    reset: () => {
      buckets.clear();
      lastPruneAt = Date.now();
    },
  };
};
