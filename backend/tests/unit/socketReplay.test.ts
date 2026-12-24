import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SerializedBall } from '../../src/services/ball.service.js';
import { broadcastBallToMatch, formatBallEvent } from '../../src/sockets/broadcaster.js';
import { subscribeWithReplay } from '../../src/sockets/replay.js';
import {
  clearAllSubscribers,
  type KrikbuzzSocket,
  normalizeMatchId,
  normalizeSince,
  registerSubscriber,
} from '../../src/sockets/roomRegistry.js';
import type { BallEventMessage } from '../../src/sockets/types.js';

const makeBall = (matchId: string, seq: number): SerializedBall => ({
  id: `ball-${matchId}-${seq}`,
  match: `match-${matchId}`,
  matchId,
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
  scoreAfter: { runs: seq, wickets: 0, overs: `0.${seq}` },
  timestamp: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
});

const createMockSocket = (id: string) => {
  const emitted: { event: string; payload: unknown }[] = [];
  const socket = {
    id,
    connected: true,
    join: vi.fn().mockResolvedValue(undefined),
    leave: vi.fn().mockResolvedValue(undefined),
    emit: vi.fn((event: string, payload: unknown) => {
      emitted.push({ event, payload });
      return true;
    }),
    disconnect: vi.fn(() => {
      socket.connected = false;
    }),
  };
  return {
    socket: socket as unknown as KrikbuzzSocket & {
      connected: boolean;
      disconnect: ReturnType<typeof vi.fn>;
    },
    emitted,
  };
};

describe('WebSocket replay, buffering, deduplication, and isolation', () => {
  beforeEach(() => {
    clearAllSubscribers();
  });

  it('validates matchId and since query parameters', () => {
    expect(normalizeMatchId('DEMO')).toBe('demo');
    expect(normalizeMatchId('ind-aus-1')).toBe('ind-aus-1');
    expect(normalizeMatchId('invalid_id!')).toBeNull();
    expect(normalizeMatchId('')).toBeNull();

    expect(normalizeSince(undefined)).toBe(0);
    expect(normalizeSince('0')).toBe(0);
    expect(normalizeSince('42')).toBe(42);
    expect(normalizeSince('-1')).toBeNull();
    expect(normalizeSince('1.5')).toBeNull();
    expect(normalizeSince('abc')).toBeNull();
  });

  it('formats ball messages with exact { type: "ball", seq, data } contract', () => {
    const ball = makeBall('demo', 7);
    expect(formatBallEvent(ball)).toEqual({
      type: 'ball',
      seq: 7,
      data: ball,
    });
  });

  it('performs race-free replay-to-live handoff with zero gaps and zero duplicates', async () => {
    const { socket, emitted } = createMockSocket('sock-race');

    let resolveFetch!: (balls: SerializedBall[]) => void;
    const delayedFetcher = () =>
      new Promise<SerializedBall[]>((resolve) => {
        resolveFetch = resolve;
      });

    // Begin replay from since=2 (MongoDB query suspended mid-flight)
    const replayPromise = subscribeWithReplay(socket, 'demo', 2, { fetcher: delayedFetcher });

    // Live balls arrive DURING the async DB query (seq=3 overlaps with DB snapshot!)
    broadcastBallToMatch('demo', makeBall('demo', 3));
    broadcastBallToMatch('demo', makeBall('demo', 4));
    broadcastBallToMatch('demo', makeBall('demo', 5));

    // Resolve DB snapshot containing seq=3 (duplicate of buffered seq=3)
    resolveFetch([makeBall('demo', 3)]);
    const summary = await replayPromise;

    expect(summary).toEqual({ replayedCount: 3, lastSeq: 5 });

    // Duplicate seq=5 arrives after live transition -> ignored
    const dupStats = broadcastBallToMatch('demo', makeBall('demo', 5));
    expect(dupStats.skippedDuplicates).toBe(1);

    // New live ball seq=6 -> delivered immediately
    const liveStats = broadcastBallToMatch('demo', makeBall('demo', 6));
    expect(liveStats.delivered).toBe(1);

    const ballSeqs = emitted
      .filter((e) => e.event === 'ball')
      .map((e) => (e.payload as BallEventMessage).seq);
    expect(ballSeqs).toEqual([3, 4, 5, 6]);

    const completeEvent = emitted.find((e) => e.event === 'replay_complete');
    expect(completeEvent?.payload).toEqual({
      type: 'replay_complete',
      matchId: 'demo',
      since: 2,
      lastSeq: 5,
      replayedCount: 3,
    });
  });

  it('isolates broadcasts strictly to the subscribed match', () => {
    const demoClient = createMockSocket('sock-demo');
    const otherClient = createMockSocket('sock-other');

    registerSubscriber(demoClient.socket, 'demo', 0, { initialMode: 'live' });
    registerSubscriber(otherClient.socket, 'other-match', 0, { initialMode: 'live' });

    broadcastBallToMatch('demo', makeBall('demo', 1));

    expect(demoClient.emitted).toHaveLength(1);
    expect(otherClient.emitted).toHaveLength(0);
  });

  it('disconnects stalled slow clients safely if replay buffer overflows', () => {
    const slowClient = createMockSocket('sock-slow');
    registerSubscriber(slowClient.socket, 'demo', 0, {
      initialMode: 'replaying',
      maxBufferSize: 2,
    });

    broadcastBallToMatch('demo', makeBall('demo', 1));
    broadcastBallToMatch('demo', makeBall('demo', 2));
    const stats = broadcastBallToMatch('demo', makeBall('demo', 3));

    expect(stats.droppedSlowClients).toBe(1);
    expect(slowClient.socket.disconnect).toHaveBeenCalledWith(true);
  });
});
