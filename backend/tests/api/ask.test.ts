import mongoose from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import * as dbConfig from '../../src/config/db.js';
import { BallModel, MatchModel } from '../../src/models/index.js';
import { clearAiCache } from '../../src/services/ai.service.js';
import { createEmptyInningsScore } from '../../src/simulation/scoring.js';

const matchObjectId = new mongoose.Types.ObjectId('67681234567890abcdef0888');

const makeMatch = () => ({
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
    home: {
      ...createEmptyInningsScore(),
      runs: 23,
      wickets: 1,
      overs: '2.0',
      balls: 12,
      runRate: 11.5,
    },
    away: createEmptyInningsScore(),
  },
  battingStats: [
    {
      name: 'R. Sharma',
      innings: 1,
      runs: 14,
      balls: 6,
      fours: 3,
      sixes: 0,
      strikeRate: 233.33,
      isOut: false,
    },
  ],
  bowlingStats: [],
  lastBallSeq: 12,
  cycleStartSeq: 0,
  simulationState: { isRunning: true, intervalMs: 3000 },
  isDemo: true,
  createdAt: new Date(),
  updatedAt: new Date(),
});

describe('POST /api/matches/:id/ask', () => {
  const app = createApp();

  beforeEach(() => {
    clearAiCache();
    delete process.env.GEMINI_API_KEY;
    vi.spyOn(dbConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(MatchModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue(makeMatch()),
    } as never);
    vi.spyOn(BallModel, 'find').mockReturnValue({
      sort: vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue([]),
        }),
      }),
    } as never);
  });

  it('returns grounded database answer for valid questions', async () => {
    const res = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'Who is the top scorer?' });

    expect(res.status).toBe(200);
    expect(res.body.answer).toContain('R. Sharma');
    expect(res.body.answer).toContain('14 run(s)');
    expect(res.body.grounded).toBe(true);
    expect(res.body.matchId).toBe('demo');
  });

  it('explicitly states when requested data is unavailable', async () => {
    const res = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the weather forecast tomorrow?' });

    expect(res.status).toBe(200);
    expect(res.body.answer).toBe('That information is not available in the match data.');
  });

  it('validates empty/invalid questions (400) and missing matches (404)', async () => {
    const empty = await request(app).post('/api/matches/demo/ask').send({ question: '   ' });
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');

    vi.spyOn(MatchModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue(null),
    } as never);
    const missing = await request(app)
      .post('/api/matches/no-such-match/ask')
      .send({ question: 'What is the score?' });
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });
});
