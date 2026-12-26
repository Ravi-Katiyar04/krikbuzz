import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BallModel } from '../../src/models/index.js';
import type { AiClientAdapter } from '../../src/services/ai.service.js';
import type { SerializedBall } from '../../src/services/ball.service.js';
import {
  buildFallbackCommentary,
  generateAndStoreBallCommentary,
} from '../../src/services/commentary.service.js';
import {
  clearAllSubscribers,
  type KrikbuzzSocket,
  registerSubscriber,
} from '../../src/sockets/roomRegistry.js';

const makeBall = (overrides: Partial<SerializedBall> = {}): SerializedBall => ({
  id: 'ball-1',
  match: 'match-1',
  matchId: 'demo',
  seq: 1,
  innings: 1,
  over: 0,
  ballInOver: 1,
  striker: 'R. Sharma',
  nonStriker: 'S. Gill',
  bowler: 'M. Starc',
  runs: { batter: 4, extras: 0, total: 4 },
  extrasType: 'none',
  isLegalDelivery: true,
  isWicket: false,
  commentary: 'Placeholder',
  scoreAfter: { runs: 4, wickets: 0, overs: '0.1' },
  timestamp: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe('AI ball-by-ball commentary service', () => {
  beforeEach(() => {
    clearAllSubscribers();
  });

  it('builds grounded fallback commentary for runs, boundaries, extras, and wickets', () => {
    expect(
      buildFallbackCommentary(makeBall({ runs: { batter: 0, extras: 0, total: 0 } }))
    ).toContain('Dot ball');
    expect(
      buildFallbackCommentary(makeBall({ runs: { batter: 1, extras: 0, total: 1 } }))
    ).toContain('1 run');
    expect(
      buildFallbackCommentary(makeBall({ runs: { batter: 4, extras: 0, total: 4 } }))
    ).toContain('FOUR!');
    expect(
      buildFallbackCommentary(makeBall({ runs: { batter: 6, extras: 0, total: 6 } }))
    ).toContain('SIX!');
    expect(
      buildFallbackCommentary(
        makeBall({
          runs: { batter: 0, extras: 1, total: 1 },
          extrasType: 'wide',
          isLegalDelivery: false,
        })
      )
    ).toContain('wide');
    expect(
      buildFallbackCommentary(
        makeBall({
          runs: { batter: 0, extras: 0, total: 0 },
          isWicket: true,
          wicket: { kind: 'caught', playerOut: 'R. Sharma', fielder: 'J. Inglis' },
        })
      )
    ).toContain('WICKET!');
  });

  it('stores Gemini commentary and broadcasts commentary_update event', async () => {
    vi.spyOn(BallModel, 'findOne').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({ commentarySource: 'placeholder' }),
      }),
    } as never);
    const updateSpy = vi.spyOn(BallModel, 'findOneAndUpdate').mockReturnValue({
      lean: vi.fn().mockResolvedValue({ seq: 1 }),
    } as never);

    const emitted: { event: string; payload: unknown }[] = [];
    const mockSocket = {
      id: 'sock-1',
      connected: true,
      join: vi.fn().mockResolvedValue(undefined),
      leave: vi.fn().mockResolvedValue(undefined),
      emit: vi.fn((event: string, payload: unknown) => {
        emitted.push({ event, payload });
        return true;
      }),
    } as unknown as KrikbuzzSocket;
    registerSubscriber(mockSocket, 'demo', 0, { initialMode: 'live' });

    const adapter: AiClientAdapter = {
      generateContent: vi.fn(async () => 'FOUR! Sharma sends Starc to the boundary.'),
    };

    const result = await generateAndStoreBallCommentary(makeBall(), { adapter });
    expect(result).toEqual({
      skipped: false,
      commentary: 'FOUR! Sharma sends Starc to the boundary.',
      source: 'gemini',
    });
    expect(updateSpy).toHaveBeenCalled();

    await new Promise((resolve) => setImmediate(resolve));
    expect(emitted).toHaveLength(1);
    expect(emitted[0]?.event).toBe('commentary_update');
  });

  it('falls back cleanly when Gemini fails', async () => {
    vi.spyOn(BallModel, 'findOne').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({ commentarySource: 'placeholder' }),
      }),
    } as never);
    vi.spyOn(BallModel, 'findOneAndUpdate').mockReturnValue({
      lean: vi.fn().mockResolvedValue({ seq: 2 }),
    } as never);

    const adapter: AiClientAdapter = {
      generateContent: vi.fn(async () => {
        throw Object.assign(new Error('rate limited'), { status: 429 });
      }),
    };

    const result = await generateAndStoreBallCommentary(makeBall({ seq: 2 }), {
      adapter,
      maxRetries: 0,
    });
    expect(result.skipped).toBe(false);
    expect(result.source).toBe('fallback');
    expect(result.commentary).toContain('FOUR!');
  });

  it('skips duplicate commentary generation for already-processed balls', async () => {
    vi.spyOn(BallModel, 'findOne').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({ commentarySource: 'gemini' }),
      }),
    } as never);

    const adapter: AiClientAdapter = {
      generateContent: vi.fn(async () => 'Should not run'),
    };

    const result = await generateAndStoreBallCommentary(makeBall({ seq: 3 }), { adapter });
    expect(result).toEqual({ skipped: true });
    expect(adapter.generateContent).not.toHaveBeenCalled();
  });
});
