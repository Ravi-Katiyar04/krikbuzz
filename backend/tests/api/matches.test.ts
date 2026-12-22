import mongoose from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import * as dbConfig from '../../src/config/db.js';
import { BallModel, MatchModel } from '../../src/models/index.js';
import { DEMO_MATCH_ID, demoBallsData, demoMatchData } from '../../src/scripts/seedData.js';

const matchObjectId = new mongoose.Types.ObjectId('67681234567890abcdef0001');
const now = new Date('2026-12-22T14:00:00.000Z');

const storedMatch = {
  _id: matchObjectId,
  ...demoMatchData,
  createdAt: now,
  updatedAt: now,
};

const storedBalls = demoBallsData.map((ball, index) => ({
  _id: new mongoose.Types.ObjectId(`67681234567890abcdef10${String(index).padStart(2, '0')}`),
  match: matchObjectId,
  matchId: DEMO_MATCH_ID,
  ...ball,
  timestamp: new Date(now.getTime() + ball.seq * 45_000),
  createdAt: now,
  updatedAt: now,
}));

const mockBallQueries = (matchFound = true) => {
  vi.spyOn(MatchModel, 'findOne').mockReturnValue({
    lean: vi.fn().mockResolvedValue(matchFound ? storedMatch : null),
  } as never);

  vi.spyOn(BallModel, 'find').mockImplementation((filter: Record<string, unknown>) => {
    const seqFilter = (filter.seq as { $gt?: number } | undefined)?.$gt ?? 0;
    const filtered = storedBalls
      .filter((b) => b.matchId === filter.matchId && b.seq > seqFilter)
      .sort((a, b) => a.seq - b.seq);

    let skipCount = 0;
    let limitCount = filtered.length;

    const chain = {
      sort: vi.fn().mockImplementation(() => chain),
      skip: vi.fn().mockImplementation((n: number) => {
        skipCount = n;
        return chain;
      }),
      limit: vi.fn().mockImplementation((n: number) => {
        limitCount = n;
        return chain;
      }),
      lean: vi
        .fn()
        .mockImplementation(async () => filtered.slice(skipCount, skipCount + limitCount)),
    };
    return chain as never;
  });

  vi.spyOn(BallModel, 'countDocuments').mockImplementation(
    async (filter: Record<string, unknown>) => {
      const seqFilter = (filter.seq as { $gt?: number } | undefined)?.$gt ?? 0;
      return storedBalls.filter((b) => b.matchId === filter.matchId && b.seq > seqFilter).length;
    }
  );

  vi.spyOn(BallModel, 'findOne').mockImplementation(
    () =>
      ({
        sort: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            lean: vi.fn().mockResolvedValue({ seq: storedBalls[storedBalls.length - 1]!.seq }),
          }),
        }),
      }) as never
  );
};

describe('Matches and Balls API', () => {
  const app = createApp();

  beforeEach(() => {
    vi.spyOn(dbConfig, 'isDatabaseConnected').mockReturnValue(true);
  });

  it('GET /api/matches returns paginated matches', async () => {
    const chain = {
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue([storedMatch]),
    };
    vi.spyOn(MatchModel, 'find').mockReturnValue(chain as never);
    vi.spyOn(MatchModel, 'countDocuments').mockResolvedValue(1);

    const res = await request(app).get('/api/matches?page=1&limit=10&status=live');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].matchId).toBe(DEMO_MATCH_ID);
    expect(res.body.data[0].id).toBe(String(matchObjectId));
    expect(res.body.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
      hasNext: false,
      hasPrev: false,
    });
  });

  it('GET /api/matches returns 400 for invalid query parameters', async () => {
    const res = await request(app).get('/api/matches?page=0&status=invalid');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /api/matches returns 503 when database is disconnected', async () => {
    vi.spyOn(dbConfig, 'isDatabaseConnected').mockReturnValue(false);

    const res = await request(app).get('/api/matches');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('GET /api/matches/demo returns demo match details', async () => {
    vi.spyOn(MatchModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue(storedMatch),
    } as never);

    const res = await request(app).get('/api/matches/demo');
    expect(res.status).toBe(200);
    expect(res.body.data.matchId).toBe(DEMO_MATCH_ID);
    expect(res.body.data.score.home.runs).toBe(23);
    expect(res.body.data.lastBallSeq).toBe(12);
  });

  it('GET /api/matches/:id returns 404 when match does not exist', async () => {
    vi.spyOn(MatchModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue(null),
    } as never);

    const res = await request(app).get('/api/matches/non-existent');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('GET /api/matches/:id returns 400 for malformed match ID', async () => {
    const res = await request(app).get('/api/matches/bad_id!');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /api/matches/demo/balls returns ascending balls and latestSeq', async () => {
    mockBallQueries(true);

    const res = await request(app).get('/api/matches/demo/balls');
    expect(res.status).toBe(200);
    expect(res.body.matchId).toBe(DEMO_MATCH_ID);
    expect(res.body.since).toBe(0);
    expect(res.body.latestSeq).toBe(12);
    expect(res.body.data).toHaveLength(12);
    expect(res.body.data.map((b: { seq: number }) => b.seq)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
  });

  it('GET /api/matches/demo/balls?since=8 filters strictly greater sequences', async () => {
    mockBallQueries(true);

    const res = await request(app).get('/api/matches/demo/balls?since=8');
    expect(res.status).toBe(200);
    expect(res.body.since).toBe(8);
    expect(res.body.latestSeq).toBe(12);
    expect(res.body.data.map((b: { seq: number }) => b.seq)).toEqual([9, 10, 11, 12]);
  });

  it('GET /api/matches/demo/balls supports pagination', async () => {
    mockBallQueries(true);

    const res = await request(app).get('/api/matches/demo/balls?page=2&limit=5');
    expect(res.status).toBe(200);
    expect(res.body.data.map((b: { seq: number }) => b.seq)).toEqual([6, 7, 8, 9, 10]);
    expect(res.body.pagination).toEqual({
      page: 2,
      limit: 5,
      total: 12,
      totalPages: 3,
      hasNext: true,
      hasPrev: true,
    });
  });

  it('GET /api/matches/demo/balls?since=-1 returns 400 validation error', async () => {
    const res = await request(app).get('/api/matches/demo/balls?since=-1');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /api/matches/missing/balls returns 404 when match is not found', async () => {
    mockBallQueries(false);

    const res = await request(app).get('/api/matches/missing/balls');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
