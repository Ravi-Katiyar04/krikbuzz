import { describe, expect, it } from 'vitest';
import { buildPaginationMeta, getSkip } from '../../src/utils/pagination.js';

describe('pagination utilities', () => {
  it('computes skip offsets accurately', () => {
    expect(getSkip({ page: 1, limit: 20 })).toBe(0);
    expect(getSkip({ page: 2, limit: 20 })).toBe(20);
    expect(getSkip({ page: 3, limit: 5 })).toBe(10);
  });

  it('builds metadata for empty result sets', () => {
    expect(buildPaginationMeta(0, { page: 1, limit: 10 })).toEqual({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
      hasNext: false,
      hasPrev: false,
    });
  });

  it('builds metadata for middle and final pages', () => {
    expect(buildPaginationMeta(12, { page: 1, limit: 5 })).toEqual({
      page: 1,
      limit: 5,
      total: 12,
      totalPages: 3,
      hasNext: true,
      hasPrev: false,
    });

    expect(buildPaginationMeta(12, { page: 2, limit: 5 })).toEqual({
      page: 2,
      limit: 5,
      total: 12,
      totalPages: 3,
      hasNext: true,
      hasPrev: true,
    });

    expect(buildPaginationMeta(12, { page: 3, limit: 5 })).toEqual({
      page: 3,
      limit: 5,
      total: 12,
      totalPages: 3,
      hasNext: false,
      hasPrev: true,
    });
  });
});
