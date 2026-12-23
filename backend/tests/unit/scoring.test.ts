import { describe, expect, it } from 'vitest';
import { DEMO_SQUADS } from '../../src/simulation/outcomes.js';
import {
  applyDeliveryToInningsScore,
  applyDeliveryToStats,
  calculateEconomy,
  calculateRunRate,
  calculateStrikeRate,
  checkInningsEndReason,
  computeMatchStateFromBalls,
  createEmptyInningsScore,
  formatOvers,
  getNextBallCoordinates,
  shouldRotateStrike,
} from '../../src/simulation/scoring.js';

describe('cricket scoring calculations', () => {
  it('formats overs and calculates rates accurately', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(1)).toBe('0.1');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(14)).toBe('2.2');

    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(12, 6)).toBe(12);
    expect(calculateRunRate(23, 12)).toBe(11.5);
    expect(calculateRunRate(10, 4)).toBe(15);

    expect(calculateStrikeRate(0, 0)).toBe(0);
    expect(calculateStrikeRate(15, 10)).toBe(150);

    expect(calculateEconomy(0, 0)).toBe(0);
    expect(calculateEconomy(18, 12)).toBe(9);
  });

  it('computes ball coordinates within valid 1..6 range', () => {
    expect(getNextBallCoordinates(0)).toEqual({ over: 0, ballInOver: 1 });
    expect(getNextBallCoordinates(5)).toEqual({ over: 0, ballInOver: 6 });
    expect(getNextBallCoordinates(6)).toEqual({ over: 1, ballInOver: 1 });
  });

  it('does not increment legal balls on wides or no-balls', () => {
    let score = createEmptyInningsScore();

    score = applyDeliveryToInningsScore(score, {
      runs: { batter: 0, extras: 1, total: 1 },
      extrasType: 'wide',
      isLegalDelivery: false,
      isWicket: false,
    });
    expect(score.runs).toBe(1);
    expect(score.balls).toBe(0);
    expect(score.overs).toBe('0.0');
    expect(score.extras).toBe(1);
    expect(score.extrasBreakdown.wide).toBe(1);

    score = applyDeliveryToInningsScore(score, {
      runs: { batter: 4, extras: 1, total: 5 },
      extrasType: 'no_ball',
      isLegalDelivery: false,
      isWicket: false,
    });
    expect(score.runs).toBe(6);
    expect(score.balls).toBe(0);
    expect(score.overs).toBe('0.0');
    expect(score.extras).toBe(2);
    expect(score.extrasBreakdown.noBall).toBe(1);

    score = applyDeliveryToInningsScore(score, {
      runs: { batter: 0, extras: 2, total: 2 },
      extrasType: 'leg_bye',
      isLegalDelivery: true,
      isWicket: false,
    });
    expect(score.runs).toBe(8);
    expect(score.balls).toBe(1);
    expect(score.overs).toBe('0.1');
    expect(score.extras).toBe(4);
    expect(score.extrasBreakdown.legBye).toBe(2);
    expect(score.runRate).toBe(48);
  });

  it('updates batting and bowling statistics accurately for extras and wickets', () => {
    let batting: ReturnType<typeof applyDeliveryToStats>['battingStats'] = [];
    let bowling: ReturnType<typeof applyDeliveryToStats>['bowlingStats'] = [];

    // Wide: bowler charged 1 run & 1 wide, batter does NOT face a ball
    ({ battingStats: batting, bowlingStats: bowling } = applyDeliveryToStats(batting, bowling, {
      innings: 1,
      striker: 'R. Sharma',
      bowler: 'M. Starc',
      runs: { batter: 0, extras: 1, total: 1 },
      extrasType: 'wide',
      isLegalDelivery: false,
      isWicket: false,
    }));
    expect(batting[0]?.balls).toBe(0);
    expect(bowling[0]?.wides).toBe(1);
    expect(bowling[0]?.legalBalls).toBe(0);
    expect(bowling[0]?.runsConceded).toBe(1);

    // Bye: legal ball, bowler NOT charged runs
    ({ battingStats: batting, bowlingStats: bowling } = applyDeliveryToStats(batting, bowling, {
      innings: 1,
      striker: 'R. Sharma',
      bowler: 'M. Starc',
      runs: { batter: 0, extras: 2, total: 2 },
      extrasType: 'bye',
      isLegalDelivery: true,
      isWicket: false,
    }));
    expect(batting[0]?.balls).toBe(1);
    expect(batting[0]?.runs).toBe(0);
    expect(bowling[0]?.legalBalls).toBe(1);
    expect(bowling[0]?.runsConceded).toBe(1);

    // Four off bat
    ({ battingStats: batting, bowlingStats: bowling } = applyDeliveryToStats(batting, bowling, {
      innings: 1,
      striker: 'R. Sharma',
      bowler: 'M. Starc',
      runs: { batter: 4, extras: 0, total: 4 },
      extrasType: 'none',
      isLegalDelivery: true,
      isWicket: false,
    }));
    expect(batting[0]?.fours).toBe(1);
    expect(batting[0]?.runs).toBe(4);
    expect(bowling[0]?.runsConceded).toBe(5);

    // Bowled wicket credits bowler
    ({ battingStats: batting, bowlingStats: bowling } = applyDeliveryToStats(batting, bowling, {
      innings: 1,
      striker: 'R. Sharma',
      bowler: 'M. Starc',
      runs: { batter: 0, extras: 0, total: 0 },
      extrasType: 'none',
      isLegalDelivery: true,
      isWicket: true,
      wicket: { kind: 'bowled', playerOut: 'R. Sharma' },
    }));
    expect(batting[0]?.isOut).toBe(true);
    expect(batting[0]?.dismissal).toBe('bowled');
    expect(bowling[0]?.wickets).toBe(1);
    expect(bowling[0]?.overs).toBe('0.3');

    // Run-out does NOT credit bowler with a wicket
    ({ battingStats: batting, bowlingStats: bowling } = applyDeliveryToStats(batting, bowling, {
      innings: 1,
      striker: 'S. Gill',
      bowler: 'M. Starc',
      runs: { batter: 0, extras: 0, total: 0 },
      extrasType: 'none',
      isLegalDelivery: true,
      isWicket: true,
      wicket: { kind: 'run_out', playerOut: 'S. Gill', fielder: 'P. Cummins' },
    }));
    expect(bowling[0]?.wickets).toBe(1);
  });

  it('handles strike rotation and innings end reasons', () => {
    expect(
      shouldRotateStrike(
        { runs: { batter: 1, extras: 0, total: 1 }, extrasType: 'none', isLegalDelivery: true },
        false
      )
    ).toBe(true);
    expect(
      shouldRotateStrike(
        { runs: { batter: 1, extras: 0, total: 1 }, extrasType: 'none', isLegalDelivery: true },
        true
      )
    ).toBe(false);
    expect(
      shouldRotateStrike(
        { runs: { batter: 0, extras: 1, total: 1 }, extrasType: 'wide', isLegalDelivery: false },
        false
      )
    ).toBe(false);

    expect(
      checkInningsEndReason({
        score: { ...createEmptyInningsScore(), wickets: 10 },
        innings: 1,
        maxOvers: 20,
      })
    ).toBe('all_out');
    expect(
      checkInningsEndReason({
        score: { ...createEmptyInningsScore(), balls: 120 },
        innings: 1,
        maxOvers: 20,
      })
    ).toBe('overs_completed');
    expect(
      checkInningsEndReason({
        score: { ...createEmptyInningsScore(), runs: 151, balls: 90 },
        innings: 2,
        maxOvers: 20,
        target: 151,
      })
    ).toBe('target_chased');
  });

  it('reconstructs match state across innings 1 and innings 2 from persisted balls', () => {
    const balls = [
      {
        innings: 1,
        striker: 'R. Sharma',
        nonStriker: 'S. Gill',
        bowler: 'M. Starc',
        runs: { batter: 6, extras: 0, total: 6 },
        extrasType: 'none' as const,
        isLegalDelivery: true,
        isWicket: false,
      },
      {
        innings: 2,
        striker: 'T. Head',
        nonStriker: 'M. Marsh',
        bowler: 'J. Bumrah',
        runs: { batter: 4, extras: 0, total: 4 },
        extrasType: 'none' as const,
        isLegalDelivery: true,
        isWicket: false,
      },
    ];

    const state = computeMatchStateFromBalls({ balls, squads: DEMO_SQUADS, maxOvers: 1 });
    expect(state.currentInnings).toBe(2);
    expect(state.target).toBe(7);
    expect(state.score.home.runs).toBe(6);
    expect(state.score.away.runs).toBe(4);
  });
});
