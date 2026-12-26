import type { Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedRequest } from '../../src/middleware/auth.js';
import { createChatRateLimiter, resetChatRateLimiter } from '../../src/middleware/chatRateLimit.js';

const createMockRes = () => {
  const headers: Record<string, string> = {};
  return {
    headers,
    setHeader: vi.fn((key: string, value: string) => {
      headers[key] = value;
    }),
  } as unknown as Response & { headers: Record<string, string> };
};

describe('server-side chat rate limiter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T10:00:00.000Z'));
    resetChatRateLimiter();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetChatRateLimiter();
  });

  it('allows 5 messages within 10 seconds and blocks the 6th with 429', () => {
    const limiter = createChatRateLimiter({ maxMessages: 5, windowMs: 10_000 });
    const req = { auth: { userId: 'user-a', role: 'fan' } } as AuthenticatedRequest;
    const res = createMockRes();

    for (let i = 0; i < 5; i++) {
      const next = vi.fn();
      limiter(req, res, next);
      expect(next).toHaveBeenCalledWith();
    }

    const blockedNext = vi.fn();
    limiter(req, res, blockedNext);
    expect(blockedNext.mock.calls[0]?.[0]).toMatchObject({
      statusCode: 429,
      code: 'RATE_LIMIT_EXCEEDED',
    });
    expect(Number(res.headers['Retry-After'])).toBeGreaterThanOrEqual(1);

    // Other users remain unaffected
    const otherNext = vi.fn();
    limiter({ auth: { userId: 'user-b', role: 'fan' } } as AuthenticatedRequest, res, otherNext);
    expect(otherNext).toHaveBeenCalledWith();

    // After 10 seconds, user-a can send again
    vi.advanceTimersByTime(10_001);
    const resetNext = vi.fn();
    limiter(req, res, resetNext);
    expect(resetNext).toHaveBeenCalledWith();
  });
});
