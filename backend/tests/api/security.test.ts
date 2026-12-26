import http from 'node:http';
import type { AddressInfo } from 'node:net';
import zlib from 'node:zlib';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRateLimiter, createApp } from '../../src/app.js';
import { createSlidingWindowRateLimiter } from '../../src/middleware/apiRateLimit.js';
import { sanitizeObjectForTest } from '../../src/middleware/sanitize.js';
import { MatchModel } from '../../src/models/index.js';
import { authRateLimiter } from '../../src/routes/auth.routes.js';
import { askRateLimiter } from '../../src/routes/match.routes.js';
import { signAccessToken } from '../../src/utils/jwt.js';

const TEST_SECRET = 'phase10-security-test-jwt-secret-with-plenty-of-length-654321';

describe('Phase 10 Security & Hardening Tests', () => {
  const app = createApp();
  let originalSecret: string | undefined;
  let originalReadyState: number;

  beforeAll(() => {
    originalSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = TEST_SECRET;
    originalReadyState = mongoose.connection.readyState;
    Object.defineProperty(mongoose.connection, 'readyState', {
      value: 1,
      configurable: true,
    });
  });

  afterAll(() => {
    process.env.JWT_SECRET = originalSecret;
    Object.defineProperty(mongoose.connection, 'readyState', {
      value: originalReadyState,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    apiRateLimiter.reset();
    authRateLimiter.reset();
    askRateLimiter.reset();
  });

  it('sets Helmet security headers and hides X-Powered-By', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
  });

  it('enforces CORS allowlist and rejects untrusted browser origins with 403', async () => {
    const allowed = await request(app).get('/api/health').set('Origin', 'http://localhost:3000');
    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    const blocked = await request(app).get('/api/health').set('Origin', 'https://evil.example.com');
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('FORBIDDEN');

    const noOrigin = await request(app).get('/api/health');
    expect(noOrigin.status).toBe(200);
  });

  it('strips NoSQL operator keys and prototype-pollution keys recursively', () => {
    const payload = {
      email: 'fan@example.com',
      $gt: '',
      'nested.dotted': 'bad',
      __proto__: { polluted: true },
      nested: {
        ok: 1,
        $ne: null,
        constructor: { hacked: true },
        items: [{ $where: '1==1', text: 'safe' }],
      },
    };

    const sanitized = sanitizeObjectForTest(payload) as Record<string, unknown>;
    expect(sanitized.email).toBe('fan@example.com');
    expect('$gt' in sanitized).toBe(false);
    expect('nested.dotted' in sanitized).toBe(false);
    expect((sanitized.nested as Record<string, unknown>).ok).toBe(1);
    expect('$ne' in (sanitized.nested as Record<string, unknown>)).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(sanitized.nested, 'constructor')).toBe(false);
    const items = (sanitized.nested as { items: Array<Record<string, unknown>> }).items;
    expect(items[0]).toEqual({ text: 'safe' });
  });

  it('blocks NoSQL operator injection attempts on POST /api/auth/login with 400 validation error', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: { $ne: '' }, password: 'Password123!' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects oversized request bodies with 413 Payload Too Large', async () => {
    const hugeText = 'x'.repeat(120 * 1024);
    const res = await request(app).post('/api/matches/demo/ask').send({ question: hugeText });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('rejects malformed JSON bodies with 400 INVALID_JSON', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad-json');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('rejects tampered and expired JWT tokens on protected routes', async () => {
    const valid = signAccessToken({
      userId: new mongoose.Types.ObjectId().toString(),
      role: 'fan',
    });
    const tampered = `${valid.slice(0, -4)}XXXX`;

    const tamperedRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tampered}`);
    expect(tamperedRes.status).toBe(401);

    const expired = signAccessToken(
      { userId: new mongoose.Types.ObjectId().toString(), role: 'fan' },
      { expiresIn: '-1s' }
    );
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expired}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('enforces sliding-window rate limiting with Retry-After and X-RateLimit headers', () => {
    const limiter = createSlidingWindowRateLimiter({
      keyPrefix: 'unit-test',
      maxRequests: 2,
      windowMs: 10_000,
    });

    const makeRes = () => {
      const headers = new Map<string, string>();
      return {
        headers,
        setHeader: (k: string, v: string) => headers.set(k, v),
      };
    };

    const req = { headers: {}, ip: '203.0.113.10', socket: { remoteAddress: '203.0.113.10' } };
    const calls: Array<unknown> = [];

    limiter.middleware(req as never, makeRes() as never, (err?: unknown) =>
      calls.push(err ?? 'ok')
    );
    limiter.middleware(req as never, makeRes() as never, (err?: unknown) =>
      calls.push(err ?? 'ok')
    );
    const blockedRes = makeRes();
    limiter.middleware(req as never, blockedRes as never, (err?: unknown) =>
      calls.push(err ?? 'ok')
    );

    expect(calls[0]).toBe('ok');
    expect(calls[1]).toBe('ok');
    expect((calls[2] as { statusCode?: number }).statusCode).toBe(429);
    expect(Number(blockedRes.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    expect(blockedRes.headers.get('X-RateLimit-Remaining')).toBe('0');
  });

  it('compresses JSON API responses over 1 KB when client accepts gzip', async () => {
    const largeMatches = Array.from({ length: 12 }, (_, idx) => ({
      _id: new mongoose.Types.ObjectId(),
      matchId: `match-${idx}`,
      title: `Match ${idx} — International T20 Broadcast Fixture`,
      format: 'T20',
      status: 'live',
      venue: { name: 'Wankhede Stadium', city: 'Mumbai', country: 'India' },
      teams: {
        home: { name: 'India', shortName: 'IND' },
        away: { name: 'Australia', shortName: 'AUS' },
      },
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    vi.spyOn(MatchModel, 'find').mockReturnValue({
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(largeMatches),
    } as never);
    vi.spyOn(MatchModel, 'countDocuments').mockResolvedValue(12);

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;

    try {
      const wire = await new Promise<{
        status: number;
        contentEncoding: string | undefined;
        raw: Buffer;
      }>((resolve, reject) => {
        const req = http.get(
          `http://127.0.0.1:${port}/api/matches`,
          { headers: { 'Accept-Encoding': 'gzip' } },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (chunk: Buffer) => chunks.push(chunk));
            res.on('end', () =>
              resolve({
                status: res.statusCode ?? 0,
                contentEncoding: res.headers['content-encoding'],
                raw: Buffer.concat(chunks),
              })
            );
          }
        );
        req.on('error', reject);
      });

      expect(wire.status).toBe(200);
      expect(wire.contentEncoding).toBe('gzip');
      const decodedBuffer = zlib.gunzipSync(wire.raw);
      expect(wire.raw.length).toBeLessThan(decodedBuffer.length);
      const decoded = JSON.parse(decodedBuffer.toString('utf8'));
      expect(decoded.data).toHaveLength(12);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
