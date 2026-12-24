import mongoose from 'mongoose';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import * as dbConfig from '../../src/config/db.js';
import { BallModel, MatchModel, PredictionModel, UserModel } from '../../src/models/index.js';
import { createEmptyInningsScore } from '../../src/simulation/scoring.js';
import { signAccessToken } from '../../src/utils/jwt.js';

const TEST_SECRET = 'pred_api_test_jwt_secret_key_with_at_least_32_characters';
const matchObjectId = new mongoose.Types.ObjectId('67681234567890abcdef0888');
const fanObjectId = new mongoose.Types.ObjectId('67681234567890abcdef0101');
const fan2ObjectId = new mongoose.Types.ObjectId('67681234567890abcdef0102');
const fan3ObjectId = new mongoose.Types.ObjectId('67681234567890abcdef0103');
const adminObjectId = new mongoose.Types.ObjectId('67681234567890abcdef0202');

const makeLiveMatch = (overrides?: Record<string, unknown>) => ({
  _id: matchObjectId,
  matchId: 'demo',
  title: 'India vs Australia — Demo',
  format: 'T20',
  status: 'live',
  venue: { name: 'Wankhede', city: 'Mumbai', country: 'India' },
  startTime: new Date(),
  teams: {
    home: { name: 'India', shortName: 'IND' },
    away: { name: 'Australia', shortName: 'AUS' },
  },
  currentInnings: 1,
  maxOvers: 20,
  score: {
    home: { ...createEmptyInningsScore(), runs: 23, wickets: 1, overs: '2.0', balls: 12 },
    away: createEmptyInningsScore(),
  },
  battingStats: [],
  bowlingStats: [],
  lastBallSeq: 12,
  cycleStartSeq: 0,
  simulationState: { isRunning: true, intervalMs: 3000 },
  isDemo: true,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe('Predictions and Leaderboard API', () => {
  const app = createApp();
  let fanToken = '';
  let adminToken = '';

  beforeAll(() => {
    process.env.JWT_SECRET = TEST_SECRET;
    fanToken = signAccessToken({ userId: String(fanObjectId), role: 'fan' });
    adminToken = signAccessToken({ userId: String(adminObjectId), role: 'admin' });
  });

  beforeEach(() => {
    vi.spyOn(dbConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(MatchModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue(makeLiveMatch()),
    } as never);
    vi.spyOn(BallModel, 'exists').mockResolvedValue(null as never);
    vi.spyOn(PredictionModel, 'exists').mockResolvedValue(null as never);
    vi.spyOn(PredictionModel, 'aggregate').mockResolvedValue([]);
  });

  it('requires authenticated fan role to submit predictions', async () => {
    const unauth = await request(app)
      .post('/api/matches/demo/predictions')
      .send({ innings: 1, over: 5, bucket: '6-10' });
    expect(unauth.status).toBe(401);

    const adminRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ innings: 1, over: 5, bucket: '6-10' });
    expect(adminRes.status).toBe(403);
    expect(adminRes.body.error.code).toBe('FORBIDDEN');
  });

  it('accepts valid fan prediction before target over begins (201)', async () => {
    vi.spyOn(PredictionModel, 'create').mockImplementation(async (doc: unknown) => {
      const payload = doc as Record<string, unknown>;
      return {
        toObject: () => ({
          _id: new mongoose.Types.ObjectId('67681234567890abcdef3001'),
          ...payload,
          pointsAwarded: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      } as never;
    });

    const res = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 5, bucket: '6-10' });

    expect(res.status).toBe(201);
    expect(res.body.data.matchId).toBe('demo');
    expect(res.body.data.innings).toBe(1);
    expect(res.body.data.over).toBe(5);
    expect(res.body.data.bucket).toBe('6-10');
    expect(res.body.data.status).toBe('pending');
  });

  it('rejects predictions when match has not started or innings already finished (409)', async () => {
    vi.spyOn(MatchModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue(makeLiveMatch({ status: 'upcoming' })),
    } as never);
    const upcomingRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 0, bucket: '0-5' });
    expect(upcomingRes.status).toBe(409);
    expect(upcomingRes.body.error.code).toBe('MATCH_NOT_LIVE');

    vi.spyOn(MatchModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue(makeLiveMatch({ currentInnings: 2 })),
    } as never);
    const finishedInnings = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 5, bucket: '6-10' });
    expect(finishedInnings.status).toBe(409);
    expect(finishedInnings.body.error.code).toBe('INNINGS_FINISHED');
  });

  it('rejects late submission after target over has started with 409 OVER_LOCKED', async () => {
    // By ball count (balls=12 means over 1 already completed)
    const lateByCount = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(lateByCount.status).toBe(409);
    expect(lateByCount.body.error.code).toBe('OVER_LOCKED');

    // By existing illegal delivery (wide/no-ball) in over 2
    vi.spyOn(BallModel, 'exists').mockResolvedValue({
      _id: new mongoose.Types.ObjectId(),
    } as never);
    const lateByBall = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 2, bucket: '6-10' });
    expect(lateByBall.status).toBe(409);
    expect(lateByBall.body.error.code).toBe('OVER_LOCKED');
  });

  it('handles duplicate and simultaneous race requests with 409 DUPLICATE_PREDICTION', async () => {
    let createdCount = 0;
    vi.spyOn(PredictionModel, 'create').mockImplementation(async (doc: unknown) => {
      createdCount += 1;
      if (createdCount > 1) {
        throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
      }
      const payload = doc as Record<string, unknown>;
      return {
        toObject: () => ({
          _id: new mongoose.Types.ObjectId(),
          ...payload,
          pointsAwarded: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      } as never;
    });

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ innings: 1, over: 5, bucket: '6-10' }),
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ innings: 1, over: 5, bucket: '6-10' }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
    const conflictResp = r1.status === 409 ? r1 : r2;
    expect(conflictResp.body.error.code).toBe('DUPLICATE_PREDICTION');
  });

  it('GET /api/matches/demo/leaderboard ranks fans cleanly with tie handling', async () => {
    vi.spyOn(PredictionModel, 'aggregate').mockResolvedValue([
      { _id: fanObjectId, totalPoints: 20, totalPredictions: 2, exactHits: 2, adjacentHits: 0 },
      { _id: fan2ObjectId, totalPoints: 20, totalPredictions: 2, exactHits: 2, adjacentHits: 0 },
      { _id: fan3ObjectId, totalPoints: 13, totalPredictions: 2, exactHits: 1, adjacentHits: 1 },
    ]);

    vi.spyOn(UserModel, 'find').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([
          { _id: fanObjectId, name: 'Aarav', handle: 'aarav_cric' },
          { _id: fan2ObjectId, name: 'Priya', handle: 'priya_fan' },
          { _id: fan3ObjectId, name: 'Kabir', handle: 'kabir_99' },
        ]),
      }),
    } as never);

    const res = await request(app).get('/api/matches/demo/leaderboard?page=1&limit=10');
    expect(res.status).toBe(200);
    expect(res.body.matchId).toBe('demo');
    expect(res.body.data.map((row: { rank: number }) => row.rank)).toEqual([1, 1, 3]);
    expect(res.body.data[0]).toEqual({
      rank: 1,
      userId: String(fanObjectId),
      name: 'Aarav',
      handle: 'aarav_cric',
      totalPoints: 20,
      totalPredictions: 2,
      exactHits: 2,
      adjacentHits: 0,
      accuracy: 100,
    });
    expect(res.body.data[0]).not.toHaveProperty('email');
    expect(res.body.data[0]).not.toHaveProperty('passwordHash');
    expect(res.body.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 3,
      totalPages: 1,
      hasNext: false,
      hasPrev: false,
    });
  });
});
