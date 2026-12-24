import mongoose from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as dbConfig from '../../src/config/db.js';
import { BallModel, type IMatch, MatchModel, PredictionModel } from '../../src/models/index.js';
import {
  isSimulatorActive,
  reconcileMatchScoreboard,
  restartSimulation,
  simulateNextBall,
  startSimulation,
  stopAllSimulators,
  stopSimulation,
} from '../../src/services/simulation.service.js';
import { createEmptyInningsScore } from '../../src/simulation/scoring.js';

interface StoredBall {
  _id: mongoose.Types.ObjectId;
  match: mongoose.Types.ObjectId;
  matchId: string;
  seq: number;
  innings: number;
  over: number;
  ballInOver: number;
  striker: string;
  nonStriker?: string;
  bowler: string;
  runs: { batter: number; extras: number; total: number };
  extrasType: string;
  isLegalDelivery: boolean;
  isWicket: boolean;
  wicket?: { kind: string; playerOut: string; fielder?: string };
  commentary: string;
  scoreAfter: { runs: number; wickets: number; overs: string };
  timestamp: Date;
}

const createInMemoryStore = (maxOvers = 1) => {
  const matchIdObj = new mongoose.Types.ObjectId('67681234567890abcdef0999');
  let match: IMatch & { _id: mongoose.Types.ObjectId } = {
    _id: matchIdObj,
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
    maxOvers,
    score: {
      home: createEmptyInningsScore(),
      away: createEmptyInningsScore(),
    },
    battingStats: [],
    bowlingStats: [],
    lastBallSeq: 0,
    cycleStartSeq: 0,
    simulationState: {
      isRunning: false,
      intervalMs: 3000,
    },
    isDemo: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const balls: StoredBall[] = [];

  const applyDotSet = (target: Record<string, unknown>, setObj: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(setObj)) {
      if (key.includes('.')) {
        const [parent, child] = key.split('.') as [string, string];
        const nested = (target[parent] as Record<string, unknown> | undefined) ?? {};
        nested[child] = value;
        target[parent] = nested;
      } else {
        target[key] = value;
      }
    }
  };

  const applyDotUnset = (target: Record<string, unknown>, unsetObj: Record<string, unknown>) => {
    for (const key of Object.keys(unsetObj)) {
      if (key.includes('.')) {
        const [parent, child] = key.split('.') as [string, string];
        const nested = target[parent] as Record<string, unknown> | undefined;
        if (nested) {
          delete nested[child];
        }
      } else {
        delete target[key];
      }
    }
  };

  const cloneMatch = () => ({
    ...match,
    _id: match._id,
    score: structuredClone(match.score),
    battingStats: structuredClone(match.battingStats),
    bowlingStats: structuredClone(match.bowlingStats),
    simulationState: { ...match.simulationState },
  });

  vi.spyOn(MatchModel, 'findOne').mockImplementation(
    () =>
      ({
        lean: vi.fn().mockImplementation(async () => cloneMatch()),
      }) as never
  );

  vi.spyOn(MatchModel, 'findOneAndUpdate').mockImplementation(
    (filter: Record<string, unknown>, update: Record<string, unknown>) =>
      ({
        lean: vi.fn().mockImplementation(async () => {
          // Simulate distributed lock check
          if ('$or' in filter) {
            const lockOwner = match.simulationState.lockOwner;
            const lockExpiresAt = match.simulationState.lockExpiresAt;
            const requestedOwner = (update.$set as Record<string, unknown>)?.[
              'simulationState.lockOwner'
            ];
            const now = Date.now();
            if (
              lockOwner &&
              lockOwner !== requestedOwner &&
              lockExpiresAt &&
              new Date(lockExpiresAt).getTime() > now
            ) {
              return null;
            }
          }

          const cloned = match as unknown as Record<string, unknown>;
          if (update.$inc) {
            for (const [k, v] of Object.entries(update.$inc as Record<string, number>)) {
              cloned[k] = Number(cloned[k] ?? 0) + v;
            }
          }
          if (update.$set) {
            applyDotSet(cloned, update.$set as Record<string, unknown>);
          }
          if (update.$unset) {
            applyDotUnset(cloned, update.$unset as Record<string, unknown>);
          }
          match = cloned as unknown as IMatch & { _id: mongoose.Types.ObjectId };
          return cloneMatch();
        }),
      }) as never
  );

  vi.spyOn(MatchModel, 'updateOne').mockImplementation(
    async (_filter: Record<string, unknown>, update: Record<string, unknown>) => {
      const cloned = match as unknown as Record<string, unknown>;
      if (update.$set) {
        applyDotSet(cloned, update.$set as Record<string, unknown>);
      }
      if (update.$unset) {
        applyDotUnset(cloned, update.$unset as Record<string, unknown>);
      }
      match = cloned as unknown as IMatch & { _id: mongoose.Types.ObjectId };
      return { acknowledged: true, modifiedCount: 1 } as never;
    }
  );

  vi.spyOn(BallModel, 'find').mockImplementation((filter: Record<string, unknown>) => {
    const seqGt = (filter.seq as { $gt?: number } | undefined)?.$gt ?? 0;
    const inningsFilter = filter.innings as number | undefined;
    const overFilter = filter.over as number | undefined;
    const filtered = balls
      .filter(
        (b) =>
          b.matchId === filter.matchId &&
          b.seq > seqGt &&
          (inningsFilter === undefined || b.innings === inningsFilter) &&
          (overFilter === undefined || b.over === overFilter)
      )
      .sort((a, b) => a.seq - b.seq);
    return {
      sort: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue(filtered),
      }),
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue(filtered),
      }),
    } as never;
  });

  vi.spyOn(BallModel, 'create').mockImplementation(async (doc: unknown) => {
    const payload = doc as Omit<StoredBall, '_id'>;
    if (balls.some((b) => b.matchId === payload.matchId && b.seq === payload.seq)) {
      throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
    }
    const created: StoredBall = {
      _id: new mongoose.Types.ObjectId(),
      ...payload,
    };
    balls.push(created);
    return created as never;
  });

  return {
    getMatch: () => match,
    getBalls: () => balls,
  };
};

describe('simulation service', () => {
  beforeEach(() => {
    vi.spyOn(dbConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(PredictionModel, 'updateMany').mockResolvedValue({
      acknowledged: true,
      modifiedCount: 0,
    } as never);
    vi.spyOn(PredictionModel, 'find').mockReturnValue({
      lean: vi.fn().mockResolvedValue([]),
    } as never);
  });

  afterEach(async () => {
    await stopAllSimulators();
  });

  it('generates strictly increasing unique sequence numbers and skips lock contention', async () => {
    const store = createInMemoryStore(20);

    // First delivery: dot (rng=0)
    const r1 = await simulateNextBall('demo', { rng: () => 0, ownerId: 'worker-a' });
    expect(r1).toEqual({ skipped: false, ballSeq: 1, restarted: false });

    // Competing instance while lock active must skip
    const locked = await simulateNextBall('demo', { rng: () => 0, ownerId: 'worker-b' });
    expect(locked).toEqual({ skipped: true, reason: 'lock_held' });

    // Second delivery by same owner: four (rng=0.72 falls in four bucket)
    const r2 = await simulateNextBall('demo', { rng: () => 0.72, ownerId: 'worker-a' });
    expect(r2).toEqual({ skipped: false, ballSeq: 2, restarted: false });

    expect(store.getBalls().map((b) => b.seq)).toEqual([1, 2]);
    expect(store.getMatch().score.home.runs).toBe(4);
    expect(store.getMatch().score.home.balls).toBe(2);
  });

  it('transitions innings 1 -> 2 and seamlessly restarts demo match without deleting balls', async () => {
    const store = createInMemoryStore(1);

    // Simulate 6 legal deliveries (four each -> 24 runs) to finish 1-over innings 1
    for (let i = 0; i < 6; i++) {
      await simulateNextBall('demo', { rng: () => 0.72, ownerId: 'worker-a' });
    }
    expect(store.getMatch().currentInnings).toBe(2);
    expect(store.getMatch().target).toBe(25);
    expect(store.getMatch().score.home.runs).toBe(24);
    expect(store.getMatch().lastBallSeq).toBe(6);

    // Simulate 6 legal deliveries in innings 2 (dots -> India wins by 24 runs)
    for (let i = 0; i < 6; i++) {
      await simulateNextBall('demo', { rng: () => 0, ownerId: 'worker-a' });
    }
    expect(store.getMatch().status).toBe('completed');
    expect(store.getMatch().result).toBe('India won by 24 run(s)');
    expect(store.getMatch().lastBallSeq).toBe(12);

    // Next tick on continuous demo match restarts fresh cycle with seq=13 (no balls deleted!)
    const restartedTick = await simulateNextBall('demo', { rng: () => 0.4, ownerId: 'worker-a' });
    expect(restartedTick.restarted).toBe(true);
    expect(restartedTick.ballSeq).toBe(13);
    expect(store.getBalls()).toHaveLength(13);
    expect(store.getMatch().cycleStartSeq).toBe(12);
    expect(store.getMatch().currentInnings).toBe(1);
    expect(store.getMatch().status).toBe('live');
  });

  it('reconciles scoreboard accurately from persisted balls after restart', async () => {
    const store = createInMemoryStore(20);
    await simulateNextBall('demo', { rng: () => 0.72, ownerId: 'worker-a' }); // 4 runs
    await simulateNextBall('demo', { rng: () => 0.4, ownerId: 'worker-a' }); // 1 run

    // Corrupt cached score to simulate stale state before restart
    store.getMatch().score.home.runs = 999;

    await reconcileMatchScoreboard('demo');
    expect(store.getMatch().score.home.runs).toBe(5);
    expect(store.getMatch().score.home.balls).toBe(2);
  });

  it('prevents duplicate timers and supports start/stop/restart lifecycle', async () => {
    const store = createInMemoryStore(20);
    await simulateNextBall('demo', { rng: () => 0.72, ownerId: 'worker-a' });

    const s1 = await startSimulation('demo', { intervalMs: 60000 });
    expect(s1.isRunning).toBe(true);
    expect(isSimulatorActive('demo')).toBe(true);

    const s2 = await startSimulation('demo', { intervalMs: 60000 });
    expect(s2.isRunning).toBe(true);

    const restarted = await restartSimulation('demo', { intervalMs: 60000 });
    expect(restarted.isRunning).toBe(true);
    expect(restarted.cycleStartSeq).toBe(1);
    expect(restarted.score.home.runs).toBe(0);
    expect(store.getBalls()).toHaveLength(1); // Historical ball preserved

    const stopped = await stopSimulation('demo');
    expect(stopped.isRunning).toBe(false);
    expect(isSimulatorActive('demo')).toBe(false);
  });
});
