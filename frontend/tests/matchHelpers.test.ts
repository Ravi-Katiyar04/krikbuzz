import { describe, expect, it } from 'vitest';
import {
  formatChatTime,
  getDeliveryLabel,
  getDeliveryTone,
  getNextPredictableOver,
  mergeUniqueBalls,
  mergeUniqueChatMessages,
  patchBallCommentary,
} from '../src/lib/matchHelpers';
import type { Ball, ChatMessage, Match } from '../src/lib/types';

const makeBall = (seq: number, overrides: Partial<Ball> = {}): Ball => ({
  id: `b-${seq}`,
  match: 'm-1',
  matchId: 'demo',
  seq,
  innings: 1,
  over: Math.floor((seq - 1) / 6),
  ballInOver: ((seq - 1) % 6) + 1,
  striker: 'R. Sharma',
  bowler: 'M. Starc',
  runs: { batter: 1, extras: 0, total: 1 },
  extrasType: 'none',
  isLegalDelivery: true,
  isWicket: false,
  commentary: `Ball ${seq}`,
  commentarySource: 'placeholder',
  scoreAfter: { runs: seq, wickets: 0, overs: `0.${seq}` },
  timestamp: '2026-12-26T10:00:00.000Z',
  ...overrides,
});

describe('match helper utilities', () => {
  it('merges, deduplicates, and sorts balls strictly ascending while preserving AI commentary', () => {
    const existing = [
      makeBall(1, { commentary: 'AI line', commentarySource: 'gemini' }),
      makeBall(2),
    ];
    const incoming = [makeBall(1, { commentary: 'Placeholder' }), makeBall(3), makeBall(2)];

    const merged = mergeUniqueBalls(existing, incoming);
    expect(merged.map((b) => b.seq)).toEqual([1, 2, 3]);
    expect(merged[0]?.commentary).toBe('AI line');
  });

  it('patches commentary updates in place by seq', () => {
    const updated = patchBallCommentary([makeBall(1), makeBall(2)], 2, 'SIX! Huge hit.', 'gemini');
    expect(updated[1]?.commentary).toBe('SIX! Huge hit.');
    expect(updated[1]?.commentarySource).toBe('gemini');
    expect(updated[0]?.commentary).toBe('Ball 1');
  });

  it('deduplicates and sorts chat messages chronologically', () => {
    const m1: ChatMessage = {
      id: 'c1',
      matchId: 'demo',
      userId: 'u1',
      username: 'Aarav',
      text: 'First',
      isPinned: false,
      timestamp: '2026-12-26T10:00:00.000Z',
    };
    const m2: ChatMessage = {
      id: 'c2',
      matchId: 'demo',
      userId: 'u2',
      username: 'Priya',
      text: 'Second',
      isPinned: false,
      timestamp: '2026-12-26T10:01:00.000Z',
    };
    const merged = mergeUniqueChatMessages([m2], [m1, m2]);
    expect(merged.map((m) => m.id)).toEqual(['c1', 'c2']);
    expect(formatChatTime(m1.timestamp)).not.toBe('');
  });

  it('computes delivery labels and tones accurately', () => {
    expect(getDeliveryLabel(makeBall(1, { isWicket: true }))).toBe('W');
    expect(getDeliveryTone(makeBall(1, { isWicket: true }))).toBe('wicket');

    expect(
      getDeliveryLabel(
        makeBall(2, { extrasType: 'wide', runs: { batter: 0, extras: 1, total: 1 } })
      )
    ).toBe('Wd');
    expect(
      getDeliveryLabel(makeBall(3, { runs: { batter: 0, extras: 0, total: 0 } }))
    ).toBe('•');
    expect(getDeliveryTone(makeBall(4, { runs: { batter: 6, extras: 0, total: 6 } }))).toBe('six');
    expect(getDeliveryTone(makeBall(5, { runs: { batter: 4, extras: 0, total: 4 } }))).toBe('four');
  });

  it('selects the next unstarted over for predictions', () => {
    const baseMatch = {
      currentInnings: 1,
      maxOvers: 20,
      score: {
        home: { balls: 12, runs: 20, wickets: 1, overs: '2.0', runRate: 10, extras: 0, extrasBreakdown: { wide: 0, noBall: 0, bye: 0, legBye: 0, penalty: 0 } },
        away: { balls: 0, runs: 0, wickets: 0, overs: '0.0', runRate: 0, extras: 0, extrasBreakdown: { wide: 0, noBall: 0, bye: 0, legBye: 0, penalty: 0 } },
      },
    } as Match;

    expect(getNextPredictableOver(baseMatch)).toBe(2);

    const midOverMatch = {
      ...baseMatch,
      score: {
        ...baseMatch.score,
        home: { ...baseMatch.score.home, balls: 13 },
      },
    } as Match;
    expect(getNextPredictableOver(midOverMatch)).toBe(3);
  });
});
