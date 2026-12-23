import type {
  BallRuns,
  ExtrasBreakdown,
  ExtrasType,
  InningsScore,
  PlayerBattingStat,
  PlayerBowlingStat,
  WicketInfo,
} from '../models/index.js';

export interface ScoringDeliveryInput {
  innings: number;
  striker: string;
  nonStriker?: string;
  bowler: string;
  runs: BallRuns;
  extrasType: ExtrasType;
  isLegalDelivery: boolean;
  isWicket: boolean;
  wicket?: WicketInfo;
}

export interface ReconstructedMatchState {
  currentInnings: number;
  target?: number;
  score: {
    home: InningsScore;
    away: InningsScore;
  };
  battingStats: PlayerBattingStat[];
  bowlingStats: PlayerBowlingStat[];
  striker: string;
  nonStriker: string;
  bowler: string;
  nextBatterIndex: number;
  bowlerIndex: number;
}

export const createEmptyExtrasBreakdown = (): ExtrasBreakdown => ({
  wide: 0,
  noBall: 0,
  bye: 0,
  legBye: 0,
  penalty: 0,
});

export const createEmptyInningsScore = (): InningsScore => ({
  runs: 0,
  wickets: 0,
  overs: '0.0',
  balls: 0,
  runRate: 0,
  extras: 0,
  extrasBreakdown: createEmptyExtrasBreakdown(),
});

const roundToTwo = (value: number): number => Math.round(value * 100) / 100;

export const formatOvers = (legalBalls: number): string => {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / 6);
  const ballsInCurrentOver = safeBalls % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
};

export const calculateRunRate = (runs: number, legalBalls: number): number => {
  if (legalBalls <= 0) {
    return 0;
  }
  return roundToTwo((runs * 6) / legalBalls);
};

export const calculateStrikeRate = (runs: number, ballsFaced: number): number => {
  if (ballsFaced <= 0) {
    return 0;
  }
  return roundToTwo((runs * 100) / ballsFaced);
};

export const calculateEconomy = (runsConceded: number, legalBalls: number): number => {
  if (legalBalls <= 0) {
    return 0;
  }
  return roundToTwo((runsConceded * 6) / legalBalls);
};

export const getNextBallCoordinates = (
  currentLegalBalls: number
): { over: number; ballInOver: number } => {
  const safeBalls = Math.max(0, Math.floor(currentLegalBalls));
  return {
    over: Math.floor(safeBalls / 6),
    ballInOver: (safeBalls % 6) + 1,
  };
};

export const applyDeliveryToInningsScore = (
  current: InningsScore,
  delivery: Pick<ScoringDeliveryInput, 'runs' | 'extrasType' | 'isLegalDelivery' | 'isWicket'>
): InningsScore => {
  const runs = current.runs + delivery.runs.total;
  const wickets = Math.min(10, current.wickets + (delivery.isWicket ? 1 : 0));
  const balls = current.balls + (delivery.isLegalDelivery ? 1 : 0);
  const extras = current.extras + delivery.runs.extras;

  const extrasBreakdown: ExtrasBreakdown = {
    ...(current.extrasBreakdown ?? createEmptyExtrasBreakdown()),
  };

  if (delivery.runs.extras > 0) {
    switch (delivery.extrasType) {
      case 'wide':
        extrasBreakdown.wide += delivery.runs.extras;
        break;
      case 'no_ball':
        extrasBreakdown.noBall += delivery.runs.extras;
        break;
      case 'bye':
        extrasBreakdown.bye += delivery.runs.extras;
        break;
      case 'leg_bye':
        extrasBreakdown.legBye += delivery.runs.extras;
        break;
      case 'penalty':
        extrasBreakdown.penalty += delivery.runs.extras;
        break;
      default:
        break;
    }
  }

  return {
    runs,
    wickets,
    balls,
    overs: formatOvers(balls),
    runRate: calculateRunRate(runs, balls),
    extras,
    extrasBreakdown,
  };
};

export const shouldRotateStrike = (
  delivery: Pick<ScoringDeliveryInput, 'runs' | 'extrasType' | 'isLegalDelivery'>,
  overCompleted: boolean
): boolean => {
  let runsForCrossing = 0;

  if (delivery.extrasType === 'wide') {
    // 1 wide stays on strike; odd extra beyond the wide penalty crosses
    runsForCrossing = Math.max(0, delivery.runs.extras - 1);
  } else if (delivery.extrasType === 'no_ball') {
    runsForCrossing = delivery.runs.batter;
  } else if (delivery.extrasType === 'bye' || delivery.extrasType === 'leg_bye') {
    runsForCrossing = delivery.runs.extras;
  } else {
    runsForCrossing = delivery.runs.batter;
  }

  const oddRuns = runsForCrossing % 2 === 1;
  return oddRuns !== overCompleted;
};

export const checkInningsEndReason = (params: {
  score: InningsScore;
  innings: number;
  maxOvers: number;
  target?: number;
}): 'target_chased' | 'all_out' | 'overs_completed' | null => {
  if (params.innings === 2 && params.target !== undefined && params.score.runs >= params.target) {
    return 'target_chased';
  }
  if (params.score.wickets >= 10) {
    return 'all_out';
  }
  if (params.score.balls >= params.maxOvers * 6) {
    return 'overs_completed';
  }
  return null;
};

const formatDismissal = (wicket?: WicketInfo): string | undefined => {
  if (!wicket) return undefined;
  return wicket.fielder ? `${wicket.kind} (${wicket.fielder})` : wicket.kind;
};

export const applyDeliveryToStats = (
  battingStats: PlayerBattingStat[],
  bowlingStats: PlayerBowlingStat[],
  delivery: ScoringDeliveryInput
): { battingStats: PlayerBattingStat[]; bowlingStats: PlayerBowlingStat[] } => {
  const nextBatting = battingStats.map((stat) => ({ ...stat }));
  const nextBowling = bowlingStats.map((stat) => ({ ...stat }));

  let batter = nextBatting.find(
    (entry) => entry.innings === delivery.innings && entry.name === delivery.striker
  );
  if (!batter) {
    batter = {
      name: delivery.striker,
      innings: delivery.innings,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      strikeRate: 0,
      isOut: false,
    };
    nextBatting.push(batter);
  }

  // Wides do not count as balls faced by the batter
  if (delivery.extrasType !== 'wide') {
    batter.balls += 1;
  }
  batter.runs += delivery.runs.batter;
  if (delivery.runs.batter === 4) {
    batter.fours += 1;
  }
  if (delivery.runs.batter === 6) {
    batter.sixes += 1;
  }
  batter.strikeRate = calculateStrikeRate(batter.runs, batter.balls);

  if (delivery.isWicket) {
    const outName = delivery.wicket?.playerOut ?? delivery.striker;
    let outBatter = nextBatting.find(
      (entry) => entry.innings === delivery.innings && entry.name === outName
    );
    if (!outBatter) {
      outBatter = {
        name: outName,
        innings: delivery.innings,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: true,
        dismissal: formatDismissal(delivery.wicket),
      };
      nextBatting.push(outBatter);
    } else {
      outBatter.isOut = true;
      outBatter.dismissal = formatDismissal(delivery.wicket);
    }
  }

  let bowler = nextBowling.find(
    (entry) => entry.innings === delivery.innings && entry.name === delivery.bowler
  );
  if (!bowler) {
    bowler = {
      name: delivery.bowler,
      innings: delivery.innings,
      legalBalls: 0,
      overs: '0.0',
      runsConceded: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
      economy: 0,
    };
    nextBowling.push(bowler);
  }

  if (delivery.isLegalDelivery) {
    bowler.legalBalls += 1;
    bowler.overs = formatOvers(bowler.legalBalls);
  }

  if (delivery.extrasType === 'wide') {
    bowler.wides += 1;
    bowler.runsConceded += delivery.runs.total;
  } else if (delivery.extrasType === 'no_ball') {
    bowler.noBalls += 1;
    bowler.runsConceded += delivery.runs.total;
  } else if (delivery.extrasType === 'none') {
    bowler.runsConceded += delivery.runs.batter;
  }
  // Byes, leg-byes, and penalties are not charged to the bowler

  if (delivery.isWicket && delivery.wicket?.kind !== 'run_out') {
    bowler.wickets += 1;
  }

  bowler.economy = calculateEconomy(bowler.runsConceded, bowler.legalBalls);

  return {
    battingStats: nextBatting,
    bowlingStats: nextBowling,
  };
};

export const computeMatchStateFromBalls = (params: {
  balls: ScoringDeliveryInput[];
  squads: {
    home: { batters: string[]; bowlers: string[] };
    away: { batters: string[]; bowlers: string[] };
  };
  maxOvers: number;
}): ReconstructedMatchState => {
  const score = {
    home: createEmptyInningsScore(),
    away: createEmptyInningsScore(),
  };

  let battingStats: PlayerBattingStat[] = [];
  let bowlingStats: PlayerBowlingStat[] = [];
  let currentInnings = 1;
  let target: number | undefined;

  const initInningsLineup = (innings: number) => {
    const battingSide = innings === 1 ? params.squads.home : params.squads.away;
    const bowlingSide = innings === 1 ? params.squads.away : params.squads.home;
    return {
      striker: battingSide.batters[0] ?? 'Batter 1',
      nonStriker: battingSide.batters[1] ?? 'Batter 2',
      bowler: bowlingSide.bowlers[0] ?? 'Bowler 1',
      nextBatterIndex: 2,
      bowlerIndex: 0,
    };
  };

  let lineup = initInningsLineup(1);

  for (const ball of params.balls) {
    if (ball.innings !== currentInnings) {
      if (currentInnings === 1 && ball.innings === 2) {
        target = score.home.runs + 1;
      }
      currentInnings = ball.innings;
      lineup = initInningsLineup(currentInnings);
    }

    const sideKey = currentInnings === 1 ? 'home' : 'away';
    const prevBalls = score[sideKey].balls;
    score[sideKey] = applyDeliveryToInningsScore(score[sideKey], ball);

    const updatedStats = applyDeliveryToStats(battingStats, bowlingStats, ball);
    battingStats = updatedStats.battingStats;
    bowlingStats = updatedStats.bowlingStats;

    const battingSide = currentInnings === 1 ? params.squads.home : params.squads.away;
    const bowlingSide = currentInnings === 1 ? params.squads.away : params.squads.home;

    lineup.striker = ball.striker;
    lineup.nonStriker = ball.nonStriker ?? lineup.nonStriker;
    lineup.bowler = ball.bowler;

    if (ball.isWicket) {
      const nextBatter = battingSide.batters[lineup.nextBatterIndex];
      if (nextBatter) {
        lineup.striker = nextBatter;
        lineup.nextBatterIndex += 1;
      }
    }

    const overCompleted =
      ball.isLegalDelivery && score[sideKey].balls > prevBalls && score[sideKey].balls % 6 === 0;
    if (shouldRotateStrike(ball, overCompleted)) {
      const temp = lineup.striker;
      lineup.striker = lineup.nonStriker;
      lineup.nonStriker = temp;
    }

    if (overCompleted && bowlingSide.bowlers.length > 0) {
      lineup.bowlerIndex = (lineup.bowlerIndex + 1) % bowlingSide.bowlers.length;
      lineup.bowler = bowlingSide.bowlers[lineup.bowlerIndex]!;
    }
  }

  // If innings 1 is finished in ball history with no innings 2 balls yet, expose target
  if (
    currentInnings === 1 &&
    checkInningsEndReason({ score: score.home, innings: 1, maxOvers: params.maxOvers }) !== null
  ) {
    target = score.home.runs + 1;
  }

  return {
    currentInnings,
    target,
    score,
    battingStats,
    bowlingStats,
    striker: lineup.striker,
    nonStriker: lineup.nonStriker,
    bowler: lineup.bowler,
    nextBatterIndex: lineup.nextBatterIndex,
    bowlerIndex: lineup.bowlerIndex,
  };
};
