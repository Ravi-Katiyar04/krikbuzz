import crypto from 'node:crypto';
import os from 'node:os';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import {
  BallModel,
  type IBall,
  type IMatch,
  type InningsScore,
  MatchModel,
} from '../models/index.js';
import { broadcastBallAsync } from '../sockets/broadcaster.js';
import type { SerializedBall } from './ball.service.js';
import { enqueueBallCommentary } from './commentary.service.js';
import { lockPredictionsForOver, scoreCompletedOverPredictions } from './prediction.service.js';
import { DEMO_SQUADS, generateDeliveryOutcome, type RngFn } from '../simulation/outcomes.js';
import {
  applyDeliveryToInningsScore,
  applyDeliveryToStats,
  checkInningsEndReason,
  computeMatchStateFromBalls,
  createEmptyInningsScore,
  getNextBallCoordinates,
  type ScoringDeliveryInput,
} from '../simulation/scoring.js';
import { ApiError } from '../utils/apiError.js';
import { assertDatabaseReady, getMatchById } from './match.service.js';

export const INSTANCE_ID = `${os.hostname()}-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;

interface SimulatorHandle {
  timer: NodeJS.Timeout;
  intervalMs: number;
  inFlight: boolean;
}

export interface SimulationStatusSnapshot {
  matchId: string;
  isRunning: boolean;
  intervalMs: number;
  lastBallSeq: number;
  cycleStartSeq: number;
  status: IMatch['status'];
  currentInnings: number;
  target?: number;
  result?: string;
  score: {
    home: InningsScore;
    away: InningsScore;
  };
}

export interface SimulateTickOptions {
  rng?: RngFn;
  ownerId?: string;
}

const activeSimulators = new Map<string, SimulatorHandle>();

const getSquadsForMatch = (match: Pick<IMatch, 'teams'>) => ({
  home: {
    teamCode: match.teams.home.shortName,
    batters: DEMO_SQUADS.home.batters,
    bowlers: DEMO_SQUADS.home.bowlers,
  },
  away: {
    teamCode: match.teams.away.shortName,
    batters: DEMO_SQUADS.away.batters,
    bowlers: DEMO_SQUADS.away.bowlers,
  },
});

const buildFreshScoreboardFields = (lastBallSeq: number, intervalMs: number) => ({
  status: 'live' as const,
  currentInnings: 1,
  target: undefined,
  result: undefined,
  cycleStartSeq: lastBallSeq,
  score: {
    home: createEmptyInningsScore(),
    away: createEmptyInningsScore(),
  },
  battingStats: [],
  bowlingStats: [],
  'simulationState.intervalMs': intervalMs,
});

const computeMatchResult = (
  match: Pick<IMatch, 'teams'>,
  homeScore: InningsScore,
  awayScore: InningsScore
): string => {
  if (awayScore.runs > homeScore.runs) {
    const wicketsRemaining = Math.max(1, 10 - awayScore.wickets);
    return `${match.teams.away.name} won by ${wicketsRemaining} wicket(s)`;
  }
  if (homeScore.runs > awayScore.runs) {
    const margin = homeScore.runs - awayScore.runs;
    return `${match.teams.home.name} won by ${margin} run(s)`;
  }
  return 'Match tied';
};

export const acquireSimulationLock = async (
  matchId: string,
  ownerId = INSTANCE_ID,
  ttlMs = env.simulatorLockTtlMs
): Promise<(IMatch & { _id: mongoose.Types.ObjectId }) | null> => {
  const now = new Date();
  const lockExpiresAt = new Date(now.getTime() + ttlMs);

  const lockedMatch = await MatchModel.findOneAndUpdate(
    {
      matchId: matchId.toLowerCase(),
      $or: [
        { 'simulationState.lockOwner': { $exists: false } },
        { 'simulationState.lockOwner': null },
        { 'simulationState.lockOwner': '' },
        { 'simulationState.lockOwner': ownerId },
        { 'simulationState.lockExpiresAt': { $lt: now } },
      ],
    },
    {
      $set: {
        'simulationState.lockOwner': ownerId,
        'simulationState.lockExpiresAt': lockExpiresAt,
      },
    },
    { new: true }
  ).lean();

  return (lockedMatch as (IMatch & { _id: mongoose.Types.ObjectId }) | null) ?? null;
};

export const releaseSimulationLock = async (
  matchId: string,
  ownerId = INSTANCE_ID
): Promise<void> => {
  await MatchModel.updateOne(
    { matchId: matchId.toLowerCase(), 'simulationState.lockOwner': ownerId },
    {
      $unset: {
        'simulationState.lockOwner': '',
        'simulationState.lockExpiresAt': '',
      },
    }
  );
};

export const reconcileMatchScoreboard = async (matchIdentifier: string): Promise<void> => {
  assertDatabaseReady();

  const match = await MatchModel.findOne({ matchId: matchIdentifier.trim().toLowerCase() }).lean();
  if (!match) {
    return;
  }

  const cycleStartSeq = match.cycleStartSeq ?? 0;
  const activeBalls = (await BallModel.find({
    matchId: match.matchId,
    seq: { $gt: cycleStartSeq },
  })
    .sort({ seq: 1 })
    .lean()) as unknown as (ScoringDeliveryInput & { seq: number })[];

  if (activeBalls.length === 0) {
    return;
  }

  const reconstructed = computeMatchStateFromBalls({
    balls: activeBalls,
    squads: getSquadsForMatch(match),
    maxOvers: match.maxOvers ?? 20,
  });

  const highestSeq = activeBalls[activeBalls.length - 1]!.seq;
  const innings2End =
    reconstructed.currentInnings === 2
      ? checkInningsEndReason({
          score: reconstructed.score.away,
          innings: 2,
          maxOvers: match.maxOvers ?? 20,
          target: reconstructed.target,
        })
      : null;

  await MatchModel.updateOne(
    { _id: match._id },
    {
      $set: {
        currentInnings: reconstructed.currentInnings,
        ...(reconstructed.target !== undefined ? { target: reconstructed.target } : {}),
        score: reconstructed.score,
        battingStats: reconstructed.battingStats,
        bowlingStats: reconstructed.bowlingStats,
        lastBallSeq: Math.max(match.lastBallSeq ?? 0, highestSeq),
        ...(innings2End
          ? {
              status: 'completed',
              result: computeMatchResult(match, reconstructed.score.home, reconstructed.score.away),
            }
          : { status: 'live' }),
      },
    }
  );

  console.log(
    `[sim] Reconciled scoreboard for match "${match.matchId}" from ${activeBalls.length} persisted ball(s) (latest seq=${highestSeq})`
  );
};

export const simulateNextBall = async (
  matchIdentifier: string,
  options: SimulateTickOptions = {}
): Promise<{ skipped: boolean; ballSeq?: number; reason?: string; restarted?: boolean }> => {
  assertDatabaseReady();

  const matchId = matchIdentifier.trim().toLowerCase();
  const ownerId = options.ownerId ?? INSTANCE_ID;
  const rng = options.rng ?? Math.random;

  const lockedMatch = await acquireSimulationLock(matchId, ownerId);
  if (!lockedMatch) {
    console.log(`[sim] Skipping tick for "${matchId}": lock held by another instance`);
    return { skipped: true, reason: 'lock_held' };
  }

  let workingMatch = lockedMatch;
  let restarted = false;

  // For a continuous demo match, seamlessly start a new innings cycle after completion
  // while preserving every historical ball and keeping seq strictly increasing.
  if (workingMatch.status === 'completed') {
    if (!workingMatch.isDemo) {
      await stopSimulation(matchId);
      return { skipped: true, reason: 'match_completed' };
    }

    const cycleStartSeq = workingMatch.lastBallSeq ?? 0;
    const intervalMs = workingMatch.simulationState?.intervalMs ?? env.simulatorIntervalMs;

    const resetDoc = await MatchModel.findOneAndUpdate(
      { _id: workingMatch._id },
      {
        $set: buildFreshScoreboardFields(cycleStartSeq, intervalMs),
        $unset: { target: '', result: '' },
      },
      { new: true }
    ).lean();

    if (!resetDoc) {
      return { skipped: true, reason: 'match_not_found' };
    }

    workingMatch = resetDoc as IMatch & { _id: mongoose.Types.ObjectId };
    restarted = true;
    console.log(
      `[sim] Demo match "${matchId}" completed previous cycle; starting fresh cycle after seq=${cycleStartSeq}`
    );
  }

  const cycleStartSeq = workingMatch.cycleStartSeq ?? 0;
  const maxOvers = workingMatch.maxOvers ?? 20;
  const squads = getSquadsForMatch(workingMatch);

  const cycleBalls = (await BallModel.find({
    matchId: workingMatch.matchId,
    seq: { $gt: cycleStartSeq },
  })
    .sort({ seq: 1 })
    .lean()) as unknown as ScoringDeliveryInput[];

  const state = computeMatchStateFromBalls({
    balls: cycleBalls,
    squads,
    maxOvers,
  });

  // If innings 1 just reached its end on the previous ball, enter innings 2 cleanly
  let innings = state.currentInnings;
  let target = state.target;
  let striker = state.striker;
  let nonStriker = state.nonStriker;
  let bowler = state.bowler;

  if (
    innings === 1 &&
    checkInningsEndReason({ score: state.score.home, innings: 1, maxOvers }) !== null
  ) {
    innings = 2;
    target = state.score.home.runs + 1;
    striker = squads.away.batters[0]!;
    nonStriker = squads.away.batters[1]!;
    bowler = squads.home.bowlers[0]!;
    console.log(`[sim] Match "${matchId}" transitioning to innings 2 (target=${target})`);
  }

  const sideKey = innings === 1 ? 'home' : 'away';
  const bowlingSide = innings === 1 ? squads.away : squads.home;
  const currentInningsScore = state.score[sideKey];
  const coordinates = getNextBallCoordinates(currentInningsScore.balls);

  const outcome = generateDeliveryOutcome(
    {
      striker,
      nonStriker,
      bowler,
      fielders: bowlingSide.batters,
    },
    rng
  );

  const updatedInningsScore = applyDeliveryToInningsScore(currentInningsScore, outcome);
  const nextScore = {
    home: innings === 1 ? updatedInningsScore : state.score.home,
    away: innings === 2 ? updatedInningsScore : state.score.away,
  };

  const deliveryForStats: ScoringDeliveryInput = {
    innings,
    striker,
    nonStriker,
    bowler,
    runs: outcome.runs,
    extrasType: outcome.extrasType,
    isLegalDelivery: outcome.isLegalDelivery,
    isWicket: outcome.isWicket,
    wicket: outcome.wicket,
  };

  const nextStats = applyDeliveryToStats(state.battingStats, state.bowlingStats, deliveryForStats);

  // Atomically reserve strictly increasing sequence number
  const seqMatch = await MatchModel.findOneAndUpdate(
    { _id: workingMatch._id },
    { $inc: { lastBallSeq: 1 } },
    { new: true }
  ).lean();

  if (!seqMatch) {
    return { skipped: true, reason: 'match_not_found' };
  }

  const nextSeq = seqMatch.lastBallSeq;
  const ballTimestamp = new Date();
  let persistedBall: SerializedBall;

  try {
    const createdDoc = await BallModel.create({
      match: workingMatch._id,
      matchId: workingMatch.matchId,
      seq: nextSeq,
      innings,
      over: coordinates.over,
      ballInOver: coordinates.ballInOver,
      striker,
      nonStriker,
      bowler,
      runs: outcome.runs,
      extrasType: outcome.extrasType,
      isLegalDelivery: outcome.isLegalDelivery,
      isWicket: outcome.isWicket,
      ...(outcome.wicket ? { wicket: outcome.wicket } : {}),
      commentary: outcome.commentary,
      scoreAfter: {
        runs: updatedInningsScore.runs,
        wickets: updatedInningsScore.wickets,
        overs: updatedInningsScore.overs,
      },
      timestamp: ballTimestamp,
    });

    const rawObj = (typeof createdDoc.toObject === 'function'
      ? createdDoc.toObject()
      : createdDoc) as unknown as IBall & { _id: unknown };
    const { _id, match: matchRef, ...rest } = rawObj;
    persistedBall = {
      id: String(_id),
      match: String(matchRef),
      ...rest,
    };
  } catch (error) {
    const mongoError = error as { code?: number };
    if (mongoError.code === 11000) {
      console.warn(`[sim] Duplicate seq=${nextSeq} prevented for "${matchId}"`);
      return { skipped: true, reason: 'duplicate_seq' };
    }
    throw error;
  }

  const endReason = checkInningsEndReason({
    score: updatedInningsScore,
    innings,
    maxOvers,
    target,
  });

  const matchUpdate: Record<string, unknown> = {
    currentInnings: innings,
    score: nextScore,
    battingStats: nextStats.battingStats,
    bowlingStats: nextStats.bowlingStats,
    status: 'live',
    'simulationState.lockExpiresAt': new Date(Date.now() + env.simulatorLockTtlMs),
  };

  if (innings === 1 && endReason !== null) {
    matchUpdate.currentInnings = 2;
    matchUpdate.target = updatedInningsScore.runs + 1;
    console.log(
      `[sim] Innings 1 ended (${endReason}) for "${matchId}". Target set to ${updatedInningsScore.runs + 1}`
    );
  } else if (target !== undefined) {
    matchUpdate.target = target;
  }

  if (innings === 2 && endReason !== null) {
    const resultText = computeMatchResult(workingMatch, nextScore.home, nextScore.away);
    matchUpdate.status = 'completed';
    matchUpdate.result = resultText;
    console.log(`[sim] Match "${matchId}" completed (${endReason}): ${resultText}`);
  }

  await MatchModel.updateOne({ _id: workingMatch._id }, { $set: matchUpdate });

  // Broadcast strictly AFTER MongoDB persistence finishes, non-blocking via setImmediate
  broadcastBallAsync(workingMatch.matchId, persistedBall);

  // Enqueue AI commentary asynchronously without blocking simulation or WebSocket delivery
  enqueueBallCommentary(persistedBall);

  // Automatically lock pending predictions as soon as the target over begins
  try {
    await lockPredictionsForOver(workingMatch.matchId, cycleStartSeq, innings, coordinates.over);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[pred] Lock warning for "${workingMatch.matchId}": ${message}`);
  }

  // Score predictions automatically when an over finishes (6 legal balls or innings ends mid-over)
  const overCompleted =
    (outcome.isLegalDelivery &&
      updatedInningsScore.balls > 0 &&
      updatedInningsScore.balls % 6 === 0) ||
    endReason !== null;

  if (overCompleted) {
    try {
      await scoreCompletedOverPredictions(
        workingMatch.matchId,
        cycleStartSeq,
        innings,
        coordinates.over
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[pred] Scoring warning for "${workingMatch.matchId}": ${message}`);
    }
  }

  console.log(
    `[sim] ${matchId} seq=${nextSeq} (${innings}.${coordinates.over}.${coordinates.ballInOver}) ${outcome.type} -> ${updatedInningsScore.runs}/${updatedInningsScore.wickets} (${updatedInningsScore.overs})`
  );

  return { skipped: false, ballSeq: nextSeq, restarted };
};

export const isSimulatorActive = (matchId: string): boolean =>
  activeSimulators.has(matchId.trim().toLowerCase());

export const getSimulationStatus = async (
  matchIdentifier: string
): Promise<SimulationStatusSnapshot> => {
  const match = await getMatchById(matchIdentifier);
  return {
    matchId: match.matchId,
    isRunning: isSimulatorActive(match.matchId) || Boolean(match.simulationState?.isRunning),
    intervalMs: match.simulationState?.intervalMs ?? env.simulatorIntervalMs,
    lastBallSeq: match.lastBallSeq ?? 0,
    cycleStartSeq: match.cycleStartSeq ?? 0,
    status: match.status,
    currentInnings: match.currentInnings,
    ...(match.target !== undefined ? { target: match.target } : {}),
    ...(match.result ? { result: match.result } : {}),
    score: match.score,
  };
};

const runGuardedTick = (matchId: string): void => {
  const handle = activeSimulators.get(matchId);
  if (!handle || handle.inFlight) {
    return;
  }

  handle.inFlight = true;
  void simulateNextBall(matchId)
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[sim] Tick error for match "${matchId}": ${message}`);
    })
    .finally(() => {
      const current = activeSimulators.get(matchId);
      if (current) {
        current.inFlight = false;
      }
    });
};

export const startSimulation = async (
  matchIdentifier: string,
  options?: { intervalMs?: number }
): Promise<SimulationStatusSnapshot> => {
  assertDatabaseReady();

  const match = await getMatchById(matchIdentifier);
  const matchId = match.matchId;
  const intervalMs = options?.intervalMs ?? env.simulatorIntervalMs;

  const existing = activeSimulators.get(matchId);
  if (existing && existing.intervalMs === intervalMs) {
    console.log(`[sim] Simulator already running for "${matchId}" (${intervalMs}ms)`);
    return getSimulationStatus(matchId);
  }

  if (existing) {
    clearInterval(existing.timer);
    activeSimulators.delete(matchId);
  }

  await MatchModel.updateOne(
    { _id: new mongoose.Types.ObjectId(match.id) },
    {
      $set: {
        status: match.status === 'completed' && !match.isDemo ? 'completed' : 'live',
        'simulationState.isRunning': true,
        'simulationState.intervalMs': intervalMs,
        'simulationState.startedAt': new Date(),
      },
      $unset: {
        'simulationState.stoppedAt': '',
      },
    }
  );

  const timer = setInterval(() => runGuardedTick(matchId), intervalMs);
  timer.unref();
  activeSimulators.set(matchId, { timer, intervalMs, inFlight: false });

  console.log(`[sim] Started ball simulator for "${matchId}" (interval=${intervalMs}ms)`);
  return getSimulationStatus(matchId);
};

export const stopSimulation = async (
  matchIdentifier: string
): Promise<SimulationStatusSnapshot> => {
  assertDatabaseReady();

  const match = await getMatchById(matchIdentifier);
  const matchId = match.matchId;

  const existing = activeSimulators.get(matchId);
  if (existing) {
    clearInterval(existing.timer);
    activeSimulators.delete(matchId);
  }

  await MatchModel.updateOne(
    { _id: new mongoose.Types.ObjectId(match.id) },
    {
      $set: {
        'simulationState.isRunning': false,
        'simulationState.stoppedAt': new Date(),
      },
      $unset: {
        'simulationState.lockOwner': '',
        'simulationState.lockExpiresAt': '',
      },
    }
  );

  console.log(`[sim] Stopped ball simulator for "${matchId}"`);
  return getSimulationStatus(matchId);
};

export const restartSimulation = async (
  matchIdentifier: string,
  options?: { intervalMs?: number }
): Promise<SimulationStatusSnapshot> => {
  assertDatabaseReady();

  const match = await getMatchById(matchIdentifier);
  const matchId = match.matchId;
  const intervalMs = options?.intervalMs ?? env.simulatorIntervalMs;

  const existing = activeSimulators.get(matchId);
  if (existing) {
    clearInterval(existing.timer);
    activeSimulators.delete(matchId);
  }

  const nextCycleStartSeq = match.lastBallSeq ?? 0;

  await MatchModel.updateOne(
    { _id: new mongoose.Types.ObjectId(match.id) },
    {
      $set: {
        ...buildFreshScoreboardFields(nextCycleStartSeq, intervalMs),
        'simulationState.isRunning': true,
        'simulationState.startedAt': new Date(),
      },
      $unset: {
        target: '',
        result: '',
        'simulationState.stoppedAt': '',
        'simulationState.lockOwner': '',
        'simulationState.lockExpiresAt': '',
      },
    }
  );

  const timer = setInterval(() => runGuardedTick(matchId), intervalMs);
  timer.unref();
  activeSimulators.set(matchId, { timer, intervalMs, inFlight: false });

  console.log(
    `[sim] Restarted ball simulator for "${matchId}" (cycleStartSeq=${nextCycleStartSeq}, interval=${intervalMs}ms)`
  );
  return getSimulationStatus(matchId);
};

export const stopAllSimulators = async (): Promise<void> => {
  const matchIds = Array.from(activeSimulators.keys());
  for (const matchId of matchIds) {
    const entry = activeSimulators.get(matchId);
    if (entry) {
      clearInterval(entry.timer);
      activeSimulators.delete(matchId);
    }
    try {
      await releaseSimulationLock(matchId);
    } catch {
      // Ignore cleanup errors during shutdown
    }
  }
  if (matchIds.length > 0) {
    console.log(`[sim] Stopped ${matchIds.length} active simulator(s)`);
  }
};

export const controlSimulation = async (
  matchIdentifier: string,
  action: 'start' | 'stop' | 'restart',
  intervalMs?: number
): Promise<SimulationStatusSnapshot & { action: 'start' | 'stop' | 'restart' }> => {
  if (!['start', 'stop', 'restart'].includes(action)) {
    throw ApiError.badRequest('Invalid simulation action');
  }

  const snapshot =
    action === 'start'
      ? await startSimulation(matchIdentifier, { intervalMs })
      : action === 'stop'
        ? await stopSimulation(matchIdentifier)
        : await restartSimulation(matchIdentifier, { intervalMs });

  return {
    action,
    ...snapshot,
  };
};
