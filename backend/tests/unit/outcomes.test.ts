import { describe, expect, it } from 'vitest';
import {
  buildDeliveryOutcome,
  DELIVERY_OUTCOME_WEIGHTS,
  type DeliveryOutcomeType,
  generateDeliveryOutcome,
  pickOutcomeType,
} from '../../src/simulation/outcomes.js';

const context = {
  striker: 'R. Sharma',
  nonStriker: 'S. Gill',
  bowler: 'M. Starc',
  fielders: ['T. Head', 'G. Maxwell', 'J. Inglis'],
};

describe('delivery outcomes module', () => {
  it('defines realistic weights summing to 100', () => {
    const total = DELIVERY_OUTCOME_WEIGHTS.reduce((sum, item) => sum + item.weight, 0);
    expect(total).toBeCloseTo(100, 5);
  });

  it('produces valid data for all 11 delivery outcome types', () => {
    const types: DeliveryOutcomeType[] = [
      'dot',
      'single',
      'double',
      'triple',
      'four',
      'six',
      'wicket',
      'wide',
      'no_ball',
      'bye',
      'leg_bye',
    ];

    for (const type of types) {
      const outcome = buildDeliveryOutcome(type, context, () => 0.1);
      expect(outcome.type).toBe(type);
      expect(outcome.runs.total).toBe(outcome.runs.batter + outcome.runs.extras);
      expect(outcome.commentary.length).toBeGreaterThan(5);

      if (type === 'wide' || type === 'no_ball') {
        expect(outcome.isLegalDelivery).toBe(false);
        expect(outcome.runs.extras).toBeGreaterThanOrEqual(1);
      } else {
        expect(outcome.isLegalDelivery).toBe(true);
      }

      if (type === 'wicket') {
        expect(outcome.isWicket).toBe(true);
        expect(outcome.wicket?.playerOut).toBe('R. Sharma');
      } else {
        expect(outcome.isWicket).toBe(false);
        expect(outcome.wicket).toBeUndefined();
      }
    }
  });

  it('selects dot on rng=0 and leg_bye near rng=0.999', () => {
    expect(pickOutcomeType(() => 0)).toBe('dot');
    expect(pickOutcomeType(() => 0.999)).toBe('leg_bye');
    const generated = generateDeliveryOutcome(context, () => 0.5);
    expect(generated.runs.total).toBe(generated.runs.batter + generated.runs.extras);
  });

  it('keeps wide batter runs at 0 and no_ball extras at 1', () => {
    const wide = buildDeliveryOutcome('wide', context, () => 0.9);
    expect(wide.runs.batter).toBe(0);
    expect(wide.runs.extras).toBe(1);
    expect(wide.extrasType).toBe('wide');

    const extraWide = buildDeliveryOutcome('wide', context, () => 0.05);
    expect(extraWide.runs.extras).toBe(2);

    const noBall = buildDeliveryOutcome('no_ball', context, () => 0.99);
    expect(noBall.extrasType).toBe('no_ball');
    expect(noBall.runs.extras).toBe(1);
    expect(noBall.runs.batter).toBe(6);
    expect(noBall.runs.total).toBe(7);
  });
});
