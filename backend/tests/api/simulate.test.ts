import mongoose from 'mongoose';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import * as dbConfig from '../../src/config/db.js';
import { MatchModel } from '../../src/models/index.js';
import { stopAllSimulators } from '../../src/services/simulation.service.js';
import { createEmptyInningsScore } from '../../src/simulation/scoring.js';
import { signAccessToken } from '../../src/utils/jwt.js';

const TEST_SECRET = 'sim_api_test_jwt_secret_key_with_at_least_32_characters';
const matchObjectId = new mongoose.Types.ObjectId('67681234567890abcdef0888');

const createMockDemoMatch = () => ({
  _id: matchObjectId,
  matchId: 'demo',
  title: 'India vs Australia — Demo',
  format: 'T20' as const,
  status: 'live' as const,
  venue: { name: 'Wankhede', city: 'Mumbai', country: 'India' },
  startTime: new Date(),
  teams: {
    home: { name: 'India', shortName: 'IND' },
    away: { name: 'Australia', shortName: 'AUS' },
  },
  currentInnings: 1,
  maxOvers: 20,
  score: {
    home: createEmptyInningsScore(),
    away: createEmptyInningsScore(),
  },
  battingStats: [],
  bowlingStats: [],
  lastBallSeq: 12,
  cycleStartSeq: 0,
  simulationState: {
    isRunning: false,
    intervalMs: 3000,
  },
  isDemo: true,
  createdAt: new Date(),
  updatedAt: new Date(),
});

describe('POST /api/matches/:id/simulate (Admin RBAC)', () => {
  const app = createApp();
  let fanToken = '';
  let adminToken = '';

  beforeAll(() => {
    process.env.JWT_SECRET = TEST_SECRET;
    fanToken = signAccessToken({ userId: '67681234567890abcdef0101', role: 'fan' });
    adminToken = signAccessToken({ userId: '67681234567890abcdef0202', role: 'admin' });
  });

  beforeEach(() => {
    vi.spyOn(dbConfig, 'isDatabaseConnected').mockReturnValue(true);
    const mockMatch = createMockDemoMatch();

    vi.spyOn(MatchModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue(mockMatch),
    } as never);
    vi.spyOn(MatchModel, 'updateOne').mockResolvedValue({
      acknowledged: true,
      modifiedCount: 1,
    } as never);
  });

  afterEach(async () => {
    await stopAllSimulators();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).post('/api/matches/demo/simulate').send({ action: 'start' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_MISSING');
  });

  it('rejects fan role with 403 FORBIDDEN', async () => {
    const res = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ action: 'start' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects invalid action or intervalMs with 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'pause', intervalMs: 100 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 when match does not exist', async () => {
    vi.spyOn(MatchModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue(null),
    } as never);

    const res = await request(app)
      .post('/api/matches/missing-match/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'start' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('allows admin to start, stop, and restart simulation', async () => {
    const startRes = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'start', intervalMs: 60000 });
    expect(startRes.status).toBe(200);
    expect(startRes.body.action).toBe('start');
    expect(startRes.body.isRunning).toBe(true);
    expect(startRes.body.matchId).toBe('demo');

    const stopRes = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'stop' });
    expect(stopRes.status).toBe(200);
    expect(stopRes.body.action).toBe('stop');
    expect(stopRes.body.isRunning).toBe(false);

    const restartRes = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'restart', intervalMs: 60000 });
    expect(restartRes.status).toBe(200);
    expect(restartRes.body.action).toBe('restart');
    expect(restartRes.body.isRunning).toBe(true);
  });
});
