import { describe, expect, it } from 'vitest';
import {
  listBallsQuerySchema,
  listMatchesQuerySchema,
  matchIdParamSchema,
} from '../../src/validators/match.validator.js';

describe('match validators', () => {
  it('accepts valid match IDs and normalizes case', () => {
    expect(matchIdParamSchema.parse({ id: 'DEMO' })).toEqual({ id: 'demo' });
    expect(matchIdParamSchema.parse({ id: 'ind-aus-t20-1' })).toEqual({ id: 'ind-aus-t20-1' });
    expect(matchIdParamSchema.parse({ id: '67681234567890abcdef1234' })).toEqual({
      id: '67681234567890abcdef1234',
    });
  });

  it('rejects invalid match IDs', () => {
    expect(matchIdParamSchema.safeParse({ id: 'bad_id!' }).success).toBe(false);
    expect(matchIdParamSchema.safeParse({ id: '   ' }).success).toBe(false);
  });

  it('applies defaults and validates match list query params', () => {
    expect(listMatchesQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
    });
    expect(
      listMatchesQuerySchema.parse({ page: '2', limit: '10', status: 'live', format: 'T20' })
    ).toEqual({
      page: 2,
      limit: 10,
      status: 'live',
      format: 'T20',
    });
    expect(listMatchesQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(listMatchesQuerySchema.safeParse({ page: '' }).success).toBe(false);
    expect(listMatchesQuerySchema.safeParse({ status: 'paused' }).success).toBe(false);
    expect(listMatchesQuerySchema.safeParse({ limit: '500' }).success).toBe(false);
  });

  it('validates balls query params including since cursor', () => {
    expect(listBallsQuerySchema.parse({})).toEqual({
      since: 0,
      page: 1,
      limit: 50,
    });
    expect(listBallsQuerySchema.parse({ since: '6', limit: '25' })).toEqual({
      since: 6,
      page: 1,
      limit: 25,
    });
    expect(listBallsQuerySchema.safeParse({ since: '-1' }).success).toBe(false);
    expect(listBallsQuerySchema.safeParse({ since: 'abc' }).success).toBe(false);
    expect(listBallsQuerySchema.safeParse({ since: '1.5' }).success).toBe(false);
    expect(listBallsQuerySchema.safeParse({ since: '' }).success).toBe(false);
  });
});
