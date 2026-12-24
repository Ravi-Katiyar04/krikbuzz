import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as createClient, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { SerializedBall } from '../../src/services/ball.service.js';
import { broadcastBallToMatch } from '../../src/sockets/broadcaster.js';
import {
  closeSocketServer,
  initializeSocketServer,
  type KrikbuzzSocketServer,
} from '../../src/sockets/index.js';
import { clearAllSubscribers } from '../../src/sockets/roomRegistry.js';
import type { BallEventMessage, ReplayCompleteMessage } from '../../src/sockets/types.js';
import { signAccessToken } from '../../src/utils/jwt.js';

const TEST_SECRET = 'ws_integration_test_jwt_secret_at_least_32_characters_long';

const makeBall = (matchId: string, seq: number): SerializedBall => ({
  id: `ball-${matchId}-${seq}`,
  match: `match-${matchId}`,
  matchId,
  seq,
  innings: 1,
  over: Math.floor((seq - 1) / 6),
  ballInOver: ((seq - 1) % 6) + 1,
  striker: 'V. Kohli',
  bowler: 'P. Cummins',
  runs: { batter: 4, extras: 0, total: 4 },
  extrasType: 'none',
  isLegalDelivery: true,
  isWicket: false,
  commentary: `Delivery ${seq}: FOUR!`,
  scoreAfter: { runs: seq * 4, wickets: 0, overs: `0.${seq}` },
  timestamp: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
});

const connectClient = (
  url: string,
  options: {
    matchId?: string;
    since?: number;
    token?: string;
    onBall?: (msg: BallEventMessage) => void;
    onReplayComplete?: (msg: ReplayCompleteMessage) => void;
  }
): Promise<ClientSocket> => {
  return new Promise((resolve, reject) => {
    const client = createClient(url, {
      path: '/ws',
      transports: ['websocket'],
      reconnection: false,
      query: {
        ...(options.matchId ? { matchId: options.matchId } : {}),
        ...(options.since !== undefined ? { since: String(options.since) } : {}),
      },
      ...(options.token ? { auth: { token: options.token } } : {}),
    });

    if (options.onBall) {
      client.on('ball', options.onBall);
    }
    if (options.onReplayComplete) {
      client.once('replay_complete', options.onReplayComplete);
    }

    client.once('connect', () => resolve(client));
    client.once('connect_error', (err) => {
      client.close();
      reject(err);
    });
  });
};

describe('WebSocket integration and 50-client load tests', () => {
  let httpServer: http.Server;
  let io: KrikbuzzSocketServer;
  let baseUrl = '';
  let fanToken = '';
  let persistedHistory: SerializedBall[] = [];

  beforeAll(async () => {
    process.env.JWT_SECRET = TEST_SECRET;
    fanToken = signAccessToken({ userId: '67681234567890abcdef0101', role: 'fan' });

    httpServer = http.createServer();
    io = initializeSocketServer(httpServer, {
      path: '/ws',
      requireAuth: true,
      replayFetcher: async (matchId, since) => {
        return persistedHistory.filter((b) => b.matchId === matchId && b.seq > since);
      },
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  beforeEach(() => {
    persistedHistory = [];
    clearAllSubscribers();
  });

  afterAll(async () => {
    await closeSocketServer(io);
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
  });

  it('rejects unauthorized, invalid, and expired JWT connections', async () => {
    await expect(connectClient(baseUrl, { matchId: 'demo', since: 0 })).rejects.toThrow(
      /TOKEN_MISSING/
    );

    await expect(
      connectClient(baseUrl, { matchId: 'demo', since: 0, token: 'bad.jwt.token' })
    ).rejects.toThrow(/INVALID_TOKEN/);

    const expiredToken = signAccessToken(
      { userId: '67681234567890abcdef0101', role: 'fan' },
      { expiresIn: '-1s' }
    );
    await expect(
      connectClient(baseUrl, { matchId: 'demo', since: 0, token: expiredToken })
    ).rejects.toThrow(/TOKEN_EXPIRED/);
  });

  it('replays missed balls ascending and transitions seamlessly to live broadcasts', async () => {
    persistedHistory = [makeBall('demo', 1), makeBall('demo', 2), makeBall('demo', 3)];

    const receivedBalls: BallEventMessage[] = [];
    let resolveReplay!: (summary: ReplayCompleteMessage) => void;
    const replayDone = new Promise<ReplayCompleteMessage>((resolve) => {
      resolveReplay = resolve;
    });

    const client = await connectClient(baseUrl, {
      matchId: 'demo',
      since: 1,
      token: fanToken,
      onBall: (msg) => receivedBalls.push(msg),
      onReplayComplete: (summary) => resolveReplay(summary),
    });

    const summary = await replayDone;
    expect(summary).toMatchObject({
      type: 'replay_complete',
      matchId: 'demo',
      since: 1,
      lastSeq: 3,
      replayedCount: 2,
    });

    const liveReceived = new Promise<BallEventMessage>((resolve) => {
      client.once('ball', resolve);
    });
    const ball4 = makeBall('demo', 4);
    persistedHistory.push(ball4);
    broadcastBallToMatch('demo', ball4);

    const liveMsg = await liveReceived;
    expect(liveMsg.type).toBe('ball');
    expect(liveMsg.seq).toBe(4);
    expect(receivedBalls.map((b) => b.seq)).toEqual([2, 3, 4]);

    // Duplicate ball 4 is ignored
    broadcastBallToMatch('demo', ball4);
    await new Promise((r) => setTimeout(r, 40));
    expect(receivedBalls.map((b) => b.seq)).toEqual([2, 3, 4]);

    client.disconnect();
  });

  it('supports heartbeat ping/pong and strict match isolation', async () => {
    const demoClient = await connectClient(baseUrl, { matchId: 'demo', since: 0, token: fanToken });
    const otherClient = await connectClient(baseUrl, {
      matchId: 'other-match',
      since: 0,
      token: fanToken,
    });

    const pong = await new Promise<{ type: string; timestamp: number }>((resolve) => {
      demoClient.once('pong_event', resolve);
      demoClient.emit('ping_event');
    });
    expect(pong.type).toBe('pong');
    expect(typeof pong.timestamp).toBe('number');

    const demoEvents: number[] = [];
    const otherEvents: number[] = [];
    demoClient.on('ball', (msg: BallEventMessage) => demoEvents.push(msg.seq));
    otherClient.on('ball', (msg: BallEventMessage) => otherEvents.push(msg.seq));

    await new Promise((r) => setTimeout(r, 40));
    broadcastBallToMatch('demo', makeBall('demo', 1));
    await new Promise((r) => setTimeout(r, 60));

    expect(demoEvents).toEqual([1]);
    expect(otherEvents).toEqual([]);

    demoClient.disconnect();
    otherClient.disconnect();
  });

  it('resumes missed balls cleanly after disconnect and reconnection', async () => {
    const client1 = await connectClient(baseUrl, { matchId: 'demo', since: 0, token: fanToken });
    const received1: number[] = [];
    client1.on('ball', (msg: BallEventMessage) => received1.push(msg.seq));

    await new Promise((r) => setTimeout(r, 40));
    const b1 = makeBall('demo', 1);
    const b2 = makeBall('demo', 2);
    persistedHistory.push(b1, b2);
    broadcastBallToMatch('demo', b1);
    broadcastBallToMatch('demo', b2);
    await new Promise((r) => setTimeout(r, 60));

    const lastSeen = Math.max(...received1);
    expect(lastSeen).toBe(2);
    client1.disconnect();

    // Balls 3 and 4 occur while client is offline
    const b3 = makeBall('demo', 3);
    const b4 = makeBall('demo', 4);
    persistedHistory.push(b3, b4);
    broadcastBallToMatch('demo', b3);
    broadcastBallToMatch('demo', b4);

    // Reconnect with since=2 (attach listeners before handshake completes)
    const replayed: number[] = [];
    let resolveDone!: () => void;
    const done = new Promise<void>((resolve) => {
      resolveDone = resolve;
    });
    const client2 = await connectClient(baseUrl, {
      matchId: 'demo',
      since: lastSeen,
      token: fanToken,
      onBall: (msg) => replayed.push(msg.seq),
      onReplayComplete: () => resolveDone(),
    });
    await done;

    expect(replayed).toEqual([3, 4]);
    client2.disconnect();
  });

  it('delivers live balls to 50 concurrent clients with latency under 1000ms', async () => {
    const CLIENT_COUNT = 50;
    const clients = await Promise.all(
      Array.from({ length: CLIENT_COUNT }, () =>
        connectClient(baseUrl, { matchId: 'demo', since: 0, token: fanToken })
      )
    );

    const startTimes = new Map<number, number>();
    const latencies: number[] = [];
    const deliveryPromises = clients.map(
      (client, index) =>
        new Promise<void>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error(`Client ${index} did not receive ball in time`)),
            2000
          );
          client.once('ball', (msg: BallEventMessage) => {
            clearTimeout(timer);
            const sentAt = startTimes.get(0) ?? performance.now();
            latencies.push(performance.now() - sentAt);
            expect(msg.type).toBe('ball');
            expect(msg.seq).toBe(1);
            resolve();
          });
        })
    );

    await new Promise((r) => setTimeout(r, 60));
    startTimes.set(0, performance.now());
    broadcastBallToMatch('demo', makeBall('demo', 1));

    await Promise.all(deliveryPromises);

    const sorted = [...latencies].sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length * 0.5)] ?? 0;
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    const max = sorted[sorted.length - 1] ?? 0;

    console.log(
      `[load-test] 50 concurrent clients — p50=${p50.toFixed(2)}ms, p95=${p95.toFixed(2)}ms, max=${max.toFixed(2)}ms`
    );

    expect(latencies).toHaveLength(CLIENT_COUNT);
    expect(max).toBeLessThan(1000);

    for (const client of clients) {
      client.disconnect();
    }
  });
});
