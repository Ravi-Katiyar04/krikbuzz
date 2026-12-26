import mongoose from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as dbConfig from '../../src/config/db.js';
import { BallModel, MatchModel } from '../../src/models/index.js';
import { type AiClientAdapter, clearAiCache } from '../../src/services/ai.service.js';
import {
  answerFromGroundedContext,
  askTheMatch,
  buildGroundedContext,
  classifyQuestionIntent,
} from '../../src/services/askMatch.service.js';
import type { SerializedMatch } from '../../src/services/match.service.js';
import { createEmptyInningsScore } from '../../src/simulation/scoring.js';

const mockMatch: SerializedMatch = {
  id: '67681234567890abcdef0888',
  matchId: 'demo',
  title: 'India vs Australia — 1st T20I (Demo)',
  format: 'T20',
  status: 'live',
  venue: { name: 'Wankhede Stadium', city: 'Mumbai', country: 'India' },
  startTime: new Date('2026-12-22T14:00:00.000Z'),
  teams: {
    home: { name: 'India', shortName: 'IND' },
    away: { name: 'Australia', shortName: 'AUS' },
  },
  currentInnings: 1,
  maxOvers: 20,
  score: {
    home: {
      ...createEmptyInningsScore(),
      runs: 48,
      wickets: 2,
      overs: '5.0',
      balls: 30,
      runRate: 9.6,
      extras: 3,
      extrasBreakdown: { wide: 2, noBall: 1, bye: 0, legBye: 0, penalty: 0 },
    },
    away: createEmptyInningsScore(),
  },
  battingStats: [
    {
      name: 'R. Sharma',
      innings: 1,
      runs: 28,
      balls: 16,
      fours: 4,
      sixes: 1,
      strikeRate: 175,
      isOut: false,
    },
    {
      name: 'S. Gill',
      innings: 1,
      runs: 12,
      balls: 10,
      fours: 2,
      sixes: 0,
      strikeRate: 120,
      isOut: true,
      dismissal: 'caught (J. Inglis)',
    },
  ],
  bowlingStats: [
    {
      name: 'J. Hazlewood',
      innings: 1,
      legalBalls: 18,
      overs: '3.0',
      runsConceded: 21,
      wickets: 2,
      wides: 1,
      noBalls: 0,
      economy: 7,
    },
  ],
  lastBallSeq: 32,
  cycleStartSeq: 0,
  simulationState: { isRunning: true, intervalMs: 3000 },
  isDemo: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe('Ask the Match grounded RAG logic', () => {
  beforeEach(() => {
    clearAiCache();
    vi.spyOn(dbConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(MatchModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: new mongoose.Types.ObjectId(mockMatch.id),
        ...mockMatch,
      }),
    } as never);
    vi.spyOn(BallModel, 'find').mockReturnValue({
      sort: vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue([]),
        }),
      }),
    } as never);
  });

  it('classifies cricket questions accurately and flags out-of-scope queries', () => {
    expect(classifyQuestionIntent('Who is the top scorer?')).toBe('top_scorer');
    expect(classifyQuestionIntent('What is the run rate?')).toBe('run_rate');
    expect(classifyQuestionIntent('How many wickets fell?')).toBe('wickets');
    expect(classifyQuestionIntent('How many overs are bowled?')).toBe('overs');
    expect(classifyQuestionIntent('What is the stadium weather?')).toBe('unavailable');
    expect(classifyQuestionIntent('What is Virat Kohli career ODI average?')).toBe('unavailable');
  });

  it('builds strictly grounded answers directly from database statistics', () => {
    const context = buildGroundedContext(mockMatch, []);
    expect(answerFromGroundedContext('top_scorer', context)).toContain('R. Sharma');
    expect(answerFromGroundedContext('top_scorer', context)).toContain('28 run(s)');
    expect(answerFromGroundedContext('run_rate', context)).toContain('9.6');
    expect(answerFromGroundedContext('overs', context)).toContain('5.0 overs');
    expect(answerFromGroundedContext('extras', context)).toContain('wides: 2');
    expect(answerFromGroundedContext('unavailable', context)).toBe(
      'That information is not available in the match data.'
    );
  });

  it('refuses unavailable data without calling Gemini', async () => {
    const adapter: AiClientAdapter = {
      generateContent: vi.fn(async () => 'Sunny 30C with 45,000 fans'),
    };

    const res = await askTheMatch('demo', 'What is the crowd size and weather?', { adapter });
    expect(res.answer).toBe('That information is not available in the match data.');
    expect(res.grounded).toBe(true);
    expect(adapter.generateContent).not.toHaveBeenCalled();
  });

  it('passes structured DB context to Gemini and falls back cleanly on error', async () => {
    const okAdapter: AiClientAdapter = {
      generateContent: vi.fn(async () => 'R. Sharma leads with 28 runs off 16 balls.'),
    };

    const geminiRes = await askTheMatch('demo', 'Who is the top scorer?', { adapter: okAdapter });
    expect(geminiRes.source).toBe('gemini');
    expect(geminiRes.answer).toContain('R. Sharma');
    const promptSent = (okAdapter.generateContent as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]
      .contents as string;
    expect(promptSent).toContain('<match_context_data>');
    expect(promptSent).toContain('<user_question_data>');

    clearAiCache();
    const failAdapter: AiClientAdapter = {
      generateContent: vi.fn(async () => {
        throw Object.assign(new Error('timeout'), { name: 'AiTimeoutError' });
      }),
    };

    const fallbackRes = await askTheMatch('demo', 'Who is the top scorer?', {
      adapter: failAdapter,
      maxRetries: 0,
    });
    expect(fallbackRes.source).toBe('fallback');
    expect(fallbackRes.answer).toContain('R. Sharma');
    expect(fallbackRes.answer).toContain('28 run(s)');
  });
});
