import http from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';
import { io as createClient, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { apiRateLimiter, createApp } from '../../src/app.js';
import {
  BallModel,
  ChatMessageModel,
  MatchModel,
  PredictionModel,
  UserModel,
} from '../../src/models/index.js';
import { resetChatRateLimiter } from '../../src/middleware/chatRateLimit.js';
import type { SerializedBall } from '../../src/services/ball.service.js';
import { broadcastBallToMatch } from '../../src/sockets/broadcaster.js';
import {
  closeSocketServer,
  initializeSocketServer,
  type KrikbuzzSocketServer,
} from '../../src/sockets/index.js';
import { signAccessToken } from '../../src/utils/jwt.js';

const TEST_SECRET = 'phase10-load-test-jwt-secret-with-plenty-of-length-987654321';

const makeBall = (seq: number): SerializedBall => ({
  id: `ball-${seq}`,
  match: '507f1f77bcf86cd799439011',
  matchId: 'demo',
  seq,
  innings: 1,
  over: Math.floor((seq - 1) / 6),
  ballInOver: ((seq - 1) % 6) + 1,
  striker: 'R. Sharma',
  bowler: 'M. Starc',
  runs: { batter: seq % 2 === 0 ? 4 : 1, extras: 0, total: seq % 2 === 0 ? 4 : 1 },
  extrasType: 'none',
  isLegalDelivery: true,
  isWicket: false,
  commentary: `Ball ${seq} delivery`,
  scoreAfter: { runs: seq * 2, wickets: 0, overs: `${Math.floor(seq / 6)}.${seq % 6}` },
  timestamp: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
});

const percentile = (values: number[], p: number): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx]!.toFixed(2));
};

describe('Phase 10 Performance & Concurrency Load Tests', () => {
  const app = createApp();
  let httpServer: http.Server;
  let io: KrikbuzzSocketServer;
  let baseUrl: string;
  let originalSecret: string | undefined;
  let originalReadyState: number;

  const ballStore = new Map<number, SerializedBall>();

  beforeAll(async () => {
    originalSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = TEST_SECRET;
    originalReadyState = mongoose.connection.readyState;
    Object.defineProperty(mongoose.connection, 'readyState', {
      value: 1,
      configurable: true,
    });

    for (let seq = 1; seq <= 10; seq += 1) {
      ballStore.set(seq, makeBall(seq));
    }

    httpServer = http.createServer(app);
    io = initializeSocketServer(httpServer, {
      path: '/ws',
      corsOrigins: ['http://localhost:3000'],
      requireAuth: true,
      replayFetcher: async (_matchId, since) =>
        [...ballStore.values()].filter((b) => b.seq > since).sort((a, b) => a.seq - b.seq),
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await closeSocketServer(io);
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    process.env.JWT_SECRET = originalSecret;
    Object.defineProperty(mongoose.connection, 'readyState', {
      value: originalReadyState,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it('delivers live balls to 50 simultaneous WebSocket clients under 1s with zero duplicates', async () => {
    const clientCount = 50;
    const sockets: Socket[] = [];
    const receivedSeqs: number[][] = Array.from({ length: clientCount }, () => []);
    const latencies: number[] = [];

    const connectPromises = Array.from({ length: clientCount }, (_, idx) => {
      const token = signAccessToken({
        userId: `load-fan-${idx}`,
        role: 'fan',
      });
      return new Promise<void>((resolve, reject) => {
        const socket = createClient(baseUrl, {
          path: '/ws',
          transports: ['websocket'],
          query: { matchId: 'demo', since: '10' },
          auth: { token },
        });
        sockets.push(socket);

        const timeout = setTimeout(() => reject(new Error(`Client ${idx} replay timeout`)), 5000);
        socket.on('ball', (evt: { seq: number }) => {
          receivedSeqs[idx]!.push(evt.seq);
          if (evt.seq === 11) {
            latencies.push(performance.now() - emitStart);
          }
        });
        socket.on('replay_complete', () => {
          clearTimeout(timeout);
          resolve();
        });
        socket.on('connect_error', (err) => {
          clearTimeout(timeout);
          reject(err);
        });
      });
    });

    await Promise.all(connectPromises);

    const deliveryDone = Promise.all(
      sockets.map(
        (socket, idx) =>
          new Promise<void>((resolve, reject) => {
            if (receivedSeqs[idx]!.includes(11)) {
              resolve();
              return;
            }
            const timer = setTimeout(
              () => reject(new Error(`Client ${idx} did not receive live seq 11`)),
              3000
            );
            socket.on('ball', (evt: { seq: number }) => {
              if (evt.seq === 11) {
                clearTimeout(timer);
                resolve();
              }
            });
          })
      )
    );

    const ball11 = makeBall(11);
    ballStore.set(11, ball11);
    const emitStart = performance.now();
    const stats = broadcastBallToMatch('demo', ball11);
    await deliveryDone;

    for (const s of sockets) {
      s.disconnect();
    }

    const avg = latencies.reduce((sum, n) => sum + n, 0) / latencies.length;
    const p95 = percentile(latencies, 95);
    const max = Math.max(...latencies);
    console.log(
      `[load:ws-50] delivered=${stats.delivered}/${clientCount} avg=${avg.toFixed(2)}ms p95=${p95}ms max=${max.toFixed(2)}ms`
    );

    expect(stats.delivered).toBe(clientCount);
    expect(max).toBeLessThan(1000);
    for (const seqs of receivedSeqs) {
      expect(seqs).toEqual([11]);
    }
  });

  it('replays missed balls seamlessly on reconnect with zero gaps and zero duplicates', async () => {
    const token = signAccessToken({ userId: 'reconnect-fan', role: 'fan' });
    const received: number[] = [];

    const connectAndReceive = (since: number, targetCount: number) =>
      new Promise<Socket>((resolve, reject) => {
        const socket = createClient(baseUrl, {
          path: '/ws',
          transports: ['websocket'],
          query: { matchId: 'demo', since: String(since) },
          auth: { token },
        });
        const timer = setTimeout(() => reject(new Error('Replay/live timeout')), 5000);
        socket.on('ball', (evt: { seq: number }) => {
          received.push(evt.seq);
          if (received.length >= targetCount) {
            clearTimeout(timer);
            resolve(socket);
          }
        });
        socket.on('connect_error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });

    // Initial connect replays seq 1..11
    const first = await connectAndReceive(0, 11);
    first.disconnect();

    // Balls 12, 13, 14 persisted while disconnected
    ballStore.set(12, makeBall(12));
    ballStore.set(13, makeBall(13));
    ballStore.set(14, makeBall(14));

    // Reconnect from lastSeq=11
    const second = await connectAndReceive(11, 14);
    second.disconnect();

    expect(received).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  });

  it('handles 50 concurrent API requests with 0% error rate', async () => {
    apiRateLimiter.reset();
    const matchDoc = {
      _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
      matchId: 'demo',
      title: 'IND vs AUS',
      format: 'T20',
      status: 'live',
      venue: { name: 'Wankhede', city: 'Mumbai', country: 'India' },
      teams: {
        home: { name: 'India', shortName: 'IND' },
        away: { name: 'Australia', shortName: 'AUS' },
      },
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    vi.spyOn(MatchModel, 'find').mockReturnValue({
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue([matchDoc]),
    } as never);
    vi.spyOn(MatchModel, 'countDocuments').mockResolvedValue(1);

    const startAll = performance.now();
    const results = await Promise.all(
      Array.from({ length: 50 }, async () => {
        const t0 = performance.now();
        const res = await request(baseUrl).get('/api/matches');
        return { status: res.status, ms: performance.now() - t0 };
      })
    );
    const totalMs = performance.now() - startAll;
    const durations = results.map((r) => r.ms);
    const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
    console.log(
      `[load:api-50] total=${totalMs.toFixed(2)}ms avg=${avg.toFixed(2)}ms p95=${percentile(durations, 95)}ms max=${Math.max(...durations).toFixed(2)}ms`
    );

    expect(results.every((r) => r.status === 200)).toBe(true);
  });

  it('enforces chat rate limit (5/10s) and prediction duplicate conflict (409) under concurrency', async () => {
    resetChatRateLimiter();
    apiRateLimiter.reset();
    const fanId = new mongoose.Types.ObjectId();
    const token = signAccessToken({ userId: String(fanId), role: 'fan' });

    const demoDoc = {
      _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
      matchId: 'demo',
      status: 'live',
      currentInnings: 1,
      maxOvers: 20,
      cycleStartSeq: 0,
      lastBallSeq: 2,
      score: {
        home: { runs: 10, wickets: 0, overs: '0.2', balls: 2, runRate: 30, extras: 0 },
        away: { runs: 0, wickets: 0, overs: '0.0', balls: 0, runRate: 0, extras: 0 },
      },
    };
    vi.spyOn(MatchModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue(demoDoc),
    } as never);
    vi.spyOn(UserModel, 'findById').mockReturnValue({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue({ _id: fanId, name: 'Burst Fan', handle: 'burst_fan' }),
    } as never);
    vi.spyOn(ChatMessageModel, 'create').mockImplementation(
      async (doc) =>
        ({
          toObject: () => ({
            _id: new mongoose.Types.ObjectId(),
            ...(doc as Record<string, unknown>),
            createdAt: new Date(),
          }),
        }) as never
    );

    // 8 simultaneous chat messages from same user -> 5 accepted (201), 3 rate limited (429)
    const chatResults = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        request(baseUrl)
          .post('/api/matches/demo/chat')
          .set('Authorization', `Bearer ${token}`)
          .send({ text: `Great shot number ${i + 1}!` })
      )
    );
    const chat201 = chatResults.filter((r) => r.status === 201).length;
    const chat429 = chatResults.filter((r) => r.status === 429).length;
    console.log(`[load:chat-8] accepted=${chat201} rateLimited=${chat429}`);
    expect(chat201).toBe(5);
    expect(chat429).toBe(3);

    // 4 simultaneous predictions for same over -> 1 created (201), 3 duplicate key conflicts (409)
    vi.spyOn(BallModel, 'exists').mockResolvedValue(null as never);
    vi.spyOn(PredictionModel, 'exists').mockResolvedValue(null as never);
    let created = false;
    vi.spyOn(PredictionModel, 'create').mockImplementation(async (doc) => {
      if (created) {
        const dup = new Error('E11000 duplicate key error') as Error & { code: number };
        dup.code = 11000;
        throw dup;
      }
      created = true;
      return {
        toObject: () => ({
          _id: new mongoose.Types.ObjectId(),
          ...(doc as Record<string, unknown>),
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      } as never;
    });
    vi.spyOn(PredictionModel, 'aggregate').mockResolvedValue([{ _id: '6-10', count: 1 }]);

    const predResults = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(baseUrl)
          .post('/api/matches/demo/predictions')
          .set('Authorization', `Bearer ${token}`)
          .send({ innings: 1, over: 6, bucket: '6-10' })
      )
    );
    const pred201 = predResults.filter((r) => r.status === 201).length;
    const pred409 = predResults.filter((r) => r.status === 409).length;
    console.log(`[load:pred-4] created=${pred201} conflicts=${pred409}`);
    expect(pred201).toBe(1);
    expect(pred409).toBe(3);
  });
});
