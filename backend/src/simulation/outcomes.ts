import type { BallRuns, ExtrasType, WicketInfo, WicketKind } from '../models/index.js';

export type DeliveryOutcomeType =
  | 'dot'
  | 'single'
  | 'double'
  | 'triple'
  | 'four'
  | 'six'
  | 'wicket'
  | 'wide'
  | 'no_ball'
  | 'bye'
  | 'leg_bye';

export interface GeneratedDeliveryOutcome {
  type: DeliveryOutcomeType;
  runs: BallRuns;
  extrasType: ExtrasType;
  isLegalDelivery: boolean;
  isWicket: boolean;
  wicket?: WicketInfo;
  commentary: string;
}

export interface DeliveryContext {
  striker: string;
  nonStriker: string;
  bowler: string;
  fielders: string[];
}

export type RngFn = () => number;

interface OutcomeWeight {
  type: DeliveryOutcomeType;
  weight: number;
}

// Realistic T20 cricket delivery distribution (sums to 100)
export const DELIVERY_OUTCOME_WEIGHTS: readonly OutcomeWeight[] = [
  { type: 'dot', weight: 30 },
  { type: 'single', weight: 28 },
  { type: 'double', weight: 9 },
  { type: 'triple', weight: 2 },
  { type: 'four', weight: 12 },
  { type: 'six', weight: 6 },
  { type: 'wicket', weight: 5 },
  { type: 'wide', weight: 3 },
  { type: 'no_ball', weight: 1.5 },
  { type: 'bye', weight: 1.5 },
  { type: 'leg_bye', weight: 2 },
];

const WICKET_KINDS: readonly WicketKind[] = [
  'caught',
  'bowled',
  'lbw',
  'run_out',
  'stumped',
  'hit_wicket',
];

export const DEMO_SQUADS: Record<
  'home' | 'away',
  { teamCode: string; batters: string[]; bowlers: string[] }
> = {
  home: {
    teamCode: 'IND',
    batters: [
      'R. Sharma',
      'S. Gill',
      'V. Kohli',
      'S. Yadav',
      'H. Pandya',
      'R. Pant',
      'R. Jadeja',
      'A. Patel',
      'J. Bumrah',
      'M. Siraj',
      'A. Singh',
    ],
    bowlers: ['J. Bumrah', 'M. Siraj', 'A. Singh', 'H. Pandya', 'R. Jadeja', 'A. Patel'],
  },
  away: {
    teamCode: 'AUS',
    batters: [
      'T. Head',
      'M. Marsh',
      'S. Smith',
      'G. Maxwell',
      'M. Stoinis',
      'J. Inglis',
      'T. David',
      'P. Cummins',
      'M. Starc',
      'A. Zampa',
      'J. Hazlewood',
    ],
    bowlers: ['M. Starc', 'J. Hazlewood', 'P. Cummins', 'A. Zampa', 'M. Stoinis', 'G. Maxwell'],
  },
};

const pickItem = <T>(items: readonly T[], rng: RngFn): T => {
  const index = Math.min(items.length - 1, Math.max(0, Math.floor(rng() * items.length)));
  return items[index]!;
};

export const pickOutcomeType = (rng: RngFn = Math.random): DeliveryOutcomeType => {
  const totalWeight = DELIVERY_OUTCOME_WEIGHTS.reduce((sum, entry) => sum + entry.weight, 0);
  let cursor = rng() * totalWeight;

  for (const entry of DELIVERY_OUTCOME_WEIGHTS) {
    cursor -= entry.weight;
    if (cursor < 0) {
      return entry.type;
    }
  }

  return 'dot';
};

export const buildDeliveryOutcome = (
  type: DeliveryOutcomeType,
  context: DeliveryContext,
  rng: RngFn = Math.random
): GeneratedDeliveryOutcome => {
  const { striker, bowler, fielders } = context;
  const fielder = fielders.length > 0 ? pickItem(fielders, rng) : 'keeper';

  switch (type) {
    case 'dot':
      return {
        type,
        runs: { batter: 0, extras: 0, total: 0 },
        extrasType: 'none',
        isLegalDelivery: true,
        isWicket: false,
        commentary: `${bowler} to ${striker}: no run. Solidly played on a tight line.`,
      };
    case 'single':
      return {
        type,
        runs: { batter: 1, extras: 0, total: 1 },
        extrasType: 'none',
        isLegalDelivery: true,
        isWicket: false,
        commentary: `${bowler} to ${striker}: 1 run. Worked into the gap to rotate strike.`,
      };
    case 'double':
      return {
        type,
        runs: { batter: 2, extras: 0, total: 2 },
        extrasType: 'none',
        isLegalDelivery: true,
        isWicket: false,
        commentary: `${bowler} to ${striker}: 2 runs. Well placed and brisk running between the wickets.`,
      };
    case 'triple':
      return {
        type,
        runs: { batter: 3, extras: 0, total: 3 },
        extrasType: 'none',
        isLegalDelivery: true,
        isWicket: false,
        commentary: `${bowler} to ${striker}: 3 runs! Timed past the infield; chased down near the rope.`,
      };
    case 'four':
      return {
        type,
        runs: { batter: 4, extras: 0, total: 4 },
        extrasType: 'none',
        isLegalDelivery: true,
        isWicket: false,
        commentary: `${bowler} to ${striker}: FOUR! Cracked cleanly to the boundary.`,
      };
    case 'six':
      return {
        type,
        runs: { batter: 6, extras: 0, total: 6 },
        extrasType: 'none',
        isLegalDelivery: true,
        isWicket: false,
        commentary: `${bowler} to ${striker}: SIX! Launched high over the ropes!`,
      };
    case 'wicket': {
      const kind = pickItem(WICKET_KINDS, rng);
      const needsFielder = kind === 'caught' || kind === 'run_out' || kind === 'stumped';
      const wicket: WicketInfo = {
        kind,
        playerOut: striker,
        ...(needsFielder ? { fielder } : {}),
      };
      const dismissalText = needsFielder ? `${kind.replace('_', ' ')} (${fielder})` : kind;
      return {
        type,
        runs: { batter: 0, extras: 0, total: 0 },
        extrasType: 'none',
        isLegalDelivery: true,
        isWicket: true,
        wicket,
        commentary: `${bowler} to ${striker}: WICKET! Out ${dismissalText}.`,
      };
    }
    case 'wide': {
      const extraRuns = rng() < 0.15 ? 2 : 1;
      return {
        type,
        runs: { batter: 0, extras: extraRuns, total: extraRuns },
        extrasType: 'wide',
        isLegalDelivery: false,
        isWicket: false,
        commentary: `${bowler} to ${striker}: WIDE! ${extraRuns} extra run(s) added; ball to be re-bowled.`,
      };
    }
    case 'no_ball': {
      const batterRuns = pickItem([0, 0, 1, 1, 4, 6] as const, rng);
      const extras = 1;
      return {
        type,
        runs: { batter: batterRuns, extras, total: batterRuns + extras },
        extrasType: 'no_ball',
        isLegalDelivery: false,
        isWicket: false,
        commentary: `${bowler} to ${striker}: NO BALL! Overstepped; ${batterRuns + extras} run(s) total.`,
      };
    }
    case 'bye': {
      const byeRuns = pickItem([1, 1, 2, 4] as const, rng);
      return {
        type,
        runs: { batter: 0, extras: byeRuns, total: byeRuns },
        extrasType: 'bye',
        isLegalDelivery: true,
        isWicket: false,
        commentary: `${bowler} to ${striker}: ${byeRuns} bye(s). Beats the batter and sneaks past the keeper.`,
      };
    }
    case 'leg_bye': {
      const legByeRuns = pickItem([1, 1, 1, 2, 4] as const, rng);
      return {
        type,
        runs: { batter: 0, extras: legByeRuns, total: legByeRuns },
        extrasType: 'leg_bye',
        isLegalDelivery: true,
        isWicket: false,
        commentary: `${bowler} to ${striker}: ${legByeRuns} leg bye(s). Deflects off the pads into space.`,
      };
    }
  }
};

export const generateDeliveryOutcome = (
  context: DeliveryContext,
  rng: RngFn = Math.random
): GeneratedDeliveryOutcome => {
  const outcomeType = pickOutcomeType(rng);
  return buildDeliveryOutcome(outcomeType, context, rng);
};
