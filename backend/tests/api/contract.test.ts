import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRateLimiter, createApp } from '../../src/app.js';
import {
  BallModel,
  ChatMessageModel,
  MatchModel,
  PredictionModel,
  UserModel,
} from '../../src/models/index.js';
import { authRateLimiter } from '../../src/routes/auth.routes.js';
import { askRateLimiter } from '../../src/routes/match.routes.js';
import { resetChatRateLimiter } from '../../src/middleware/chatRateLimit.js';
import { signAccessToken } from '../../src/utils/jwt.js';

const TEST_SECRET = 'phase10-contract-test-jwt-secret-with-plenty-of-length-123456';

const demoMatchId = new mongoose.Types.ObjectId();
const fanId = new mongoose.Types.ObjectId();
const adminId = new mongoose.Types.ObjectId();

const mockMatch = {
  _id: demoMatchId,
  matchId: 'demo',
  title: 'IND vs AUS Live Demo',
  format: 'T20',
  status: 'live',
  currentInnings: 1,
  maxOvers: 20,
  lastBallSeq: 2,
  cycleStartSeq: 0,
  venue: { name: 'Wankhede Stadium', city: 'Mumbai', country: 'India' },
  teams: {
    home: { name: 'India', shortName: 'IND', color: '#1d4ed8' },
    away: { name: 'Australia', shortName: 'AUS', color: '#eab308' },
  },
  score: {
    home: { runs: 10, wickets: 0, overs: '0.2', balls: 2, runRate: 30, extras: 0 },
    away: { runs: 0, wickets: 0, overs: '0.0', balls: 0, runRate: 0, extras: 0 },
  },
  battingStats: [],
  bowlingStats: [],
  startTime: new Date('2026-12-26T10:00:00.000Z'),
  createdAt: new Date('2026-12-26T10:00:00.000Z'),
  updatedAt: new Date('2026-12-26T10:00:00.000Z'),
};

const mockBall = {
  _id: new mongoose.Types.ObjectId(),
  match: demoMatchId,
  matchId: 'demo',
  seq: 2,
  innings: 1,
  over: 0,
  ballInOver: 2,
  striker: 'R. Sharma',
  bowler: 'M. Starc',
  runs: { batter: 6, extras: 0, total: 6 },
  extrasType: 'none',
  isLegalDelivery: true,
  isWicket: false,
  commentary: 'Huge six over deep mid-wicket!',
  scoreAfter: { runs: 10, wickets: 0, overs: '0.2' },
  timestamp: new Date('2026-12-26T10:01:00.000Z'),
  createdAt: new Date('2026-12-26T10:01:00.000Z'),
  updatedAt: new Date('2026-12-26T10:01:00.000Z'),
};

const chainableLean = <T>(value: T) => ({
  sort: vi.fn().mockReturnThis(),
  skip: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  lean: vi.fn().mockResolvedValue(value),
});

describe('Phase 10 Mandatory API Contract Verification', () => {
  const app = createApp();
  let originalSecret: string | undefined;
  let originalReadyState: number;
  let fanToken: string;
  let adminToken: string;

  beforeAll(() => {
    originalSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = TEST_SECRET;
    originalReadyState = mongoose.connection.readyState;
    Object.defineProperty(mongoose.connection, 'readyState', {
      value: 1,
      configurable: true,
    });
    fanToken = signAccessToken({ userId: String(fanId), role: 'fan' });
    adminToken = signAccessToken({ userId: String(adminId), role: 'admin' });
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
    resetChatRateLimiter();
  });

  it('1. GET /api/health returns exact {"status":"ok"}', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('2. POST /api/auth/signup creates a fan user without exposing passwordHash', async () => {
    vi.spyOn(UserModel, 'exists').mockResolvedValue(null);
    vi.spyOn(UserModel, 'create').mockImplementation(
      async (doc) =>
        ({
          _id: fanId,
          toObject: () => ({
            _id: fanId,
            ...(doc as Record<string, unknown>),
            role: 'fan',
            stats: { totalPredictions: 0, correctPredictions: 0, points: 0 },
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        }) as never
    );

    const res = await request(app).post('/api/auth/signup').send({
      name: 'Contract Fan',
      email: 'contract.fan@example.com',
      password: 'Password123!',
    });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      email: 'contract.fan@example.com',
      role: 'fan',
    });
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('3. POST /api/auth/login returns { token, user }', async () => {
    const passwordHash = await bcrypt.hash('Password123!', 4);
    vi.spyOn(UserModel, 'findOne').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: fanId,
          name: 'Contract Fan',
          email: 'contract.fan@example.com',
          handle: 'contract_fan',
          role: 'fan',
          passwordHash,
          stats: { totalPredictions: 0, correctPredictions: 0, points: 0 },
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      }),
    } as never);

    const res = await request(app).post('/api/auth/login').send({
      email: 'contract.fan@example.com',
      password: 'Password123!',
    });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user.email).toBe('contract.fan@example.com');
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('4. GET /api/matches returns paginated matches list', async () => {
    vi.spyOn(MatchModel, 'find').mockReturnValue(chainableLean([mockMatch]) as never);
    vi.spyOn(MatchModel, 'countDocuments').mockResolvedValue(1);

    const res = await request(app).get('/api/matches');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data[0].matchId).toBe('demo');
    expect(res.body.pagination).toMatchObject({ page: 1, total: 1 });
  });

  it('5. GET /api/matches/:id/balls?since=<seq> returns ascending balls after seq', async () => {
    vi.spyOn(MatchModel, 'findOne').mockReturnValue(chainableLean(mockMatch) as never);
    vi.spyOn(BallModel, 'find').mockReturnValue(chainableLean([mockBall]) as never);
    vi.spyOn(BallModel, 'countDocuments').mockResolvedValue(1);
    vi.spyOn(BallModel, 'findOne').mockReturnValue(chainableLean({ seq: 2 }) as never);

    const res = await request(app).get('/api/matches/demo/balls?since=1');
    expect(res.status).toBe(200);
    expect(res.body.matchId).toBe('demo');
    expect(res.body.since).toBe(1);
    expect(res.body.latestSeq).toBe(2);
    expect(res.body.data[0].seq).toBe(2);
  });

  it('6. POST /api/matches/:id/predictions requires fan auth and accepts {innings,over,bucket}', async () => {
    const unauth = await request(app)
      .post('/api/matches/demo/predictions')
      .send({ innings: 1, over: 5, bucket: '6-10' });
    expect(unauth.status).toBe(401);

    const adminAttempt = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ innings: 1, over: 5, bucket: '6-10' });
    expect(adminAttempt.status).toBe(403);

    vi.spyOn(MatchModel, 'findOne').mockReturnValue(chainableLean(mockMatch) as never);
    vi.spyOn(BallModel, 'exists').mockResolvedValue(null as never);
    vi.spyOn(PredictionModel, 'exists').mockResolvedValue(null as never);
    vi.spyOn(PredictionModel, 'create').mockResolvedValue({
      toObject: () => ({
        _id: new mongoose.Types.ObjectId(),
        matchId: 'demo',
        user: fanId,
        innings: 1,
        over: 5,
        bucket: '6-10',
        status: 'pending',
        pointsAwarded: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    } as never);
    vi.spyOn(PredictionModel, 'aggregate').mockResolvedValue([{ _id: '6-10', count: 1 }]);

    const res = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 5, bucket: '6-10' });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      matchId: 'demo',
      innings: 1,
      over: 5,
      bucket: '6-10',
      status: 'pending',
    });
  });

  it('7. GET /api/matches/:id/leaderboard returns ranked leaderboard', async () => {
    vi.spyOn(MatchModel, 'findOne').mockReturnValue(chainableLean(mockMatch) as never);
    vi.spyOn(PredictionModel, 'aggregate').mockResolvedValue([
      {
        _id: fanId,
        totalPoints: 13,
        totalPredictions: 2,
        exactHits: 1,
        adjacentHits: 1,
      },
    ]);
    vi.spyOn(UserModel, 'find').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([
          {
            _id: fanId,
            name: 'Contract Fan',
            handle: 'contract_fan',
          },
        ]),
      }),
    } as never);

    const res = await request(app).get('/api/matches/demo/leaderboard');
    expect(res.status).toBe(200);
    expect(res.body.matchId).toBe('demo');
    expect(res.body.data[0]).toMatchObject({
      rank: 1,
      totalPoints: 13,
    });
    expect(res.body.data[0]).not.toHaveProperty('email');
    expect(res.body.data[0]).not.toHaveProperty('passwordHash');
  });

  it('8. POST /api/matches/:id/chat requires auth and returns approved chat message', async () => {
    const unauth = await request(app)
      .post('/api/matches/demo/chat')
      .send({ text: 'India needs 20 runs!' });
    expect(unauth.status).toBe(401);

    vi.spyOn(MatchModel, 'findOne').mockReturnValue(chainableLean(mockMatch) as never);
    vi.spyOn(UserModel, 'findById').mockReturnValue(
      chainableLean({
        _id: fanId,
        name: 'Contract Fan',
        handle: 'contract_fan',
      }) as never
    );
    vi.spyOn(ChatMessageModel, 'create').mockResolvedValue({
      toObject: () => ({
        _id: new mongoose.Types.ObjectId(),
        matchId: 'demo',
        user: fanId,
        username: 'Contract Fan',
        handle: 'contract_fan',
        message: 'India needs 20 runs!',
        moderationStatus: 'approved',
        moderationSource: 'fallback',
        createdAt: new Date(),
      }),
    } as never);

    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'India needs 20 runs!' });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      matchId: 'demo',
      text: 'India needs 20 runs!',
    });
    expect(res.body.data).toHaveProperty('timestamp');
    expect(res.body.data).toHaveProperty('username');
  });

  it('9. POST /api/matches/:id/ask returns { answer } grounded in match stats', async () => {
    vi.spyOn(MatchModel, 'findOne').mockReturnValue(chainableLean(mockMatch) as never);
    vi.spyOn(BallModel, 'find').mockReturnValue(chainableLean([mockBall]) as never);

    const res = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the current score?' });

    expect(res.status).toBe(200);
    expect(typeof res.body.answer).toBe('string');
    expect(res.body.answer.length).toBeGreaterThan(0);
  });

  it('10. POST /api/matches/:id/simulate enforces admin RBAC and validates action', async () => {
    const unauth = await request(app).post('/api/matches/demo/simulate').send({ action: 'start' });
    expect(unauth.status).toBe(401);

    const fanAttempt = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ action: 'start' });
    expect(fanAttempt.status).toBe(403);

    const badAction = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'invalid' });
    expect(badAction.status).toBe(400);
  });
});
