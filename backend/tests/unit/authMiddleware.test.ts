import type { NextFunction, Response } from 'express';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { authenticate, authorize, type AuthenticatedRequest } from '../../src/middleware/auth.js';
import { ApiError } from '../../src/utils/apiError.js';
import { signAccessToken, verifyAccessToken } from '../../src/utils/jwt.js';

const TEST_SECRET = 'unit_test_jwt_secret_key_with_at_least_32_characters_long';

describe('JWT utilities and auth/RBAC middleware', () => {
  beforeAll(() => {
    process.env.JWT_SECRET = TEST_SECRET;
  });

  it('signs and verifies access tokens with userId and role', () => {
    const token = signAccessToken({ userId: '67681234567890abcdef0001', role: 'fan' });
    const decoded = verifyAccessToken(token);
    expect(decoded).toEqual({ userId: '67681234567890abcdef0001', role: 'fan' });
  });

  it('rejects expired JWT tokens with TOKEN_EXPIRED', () => {
    const expiredToken = signAccessToken(
      { userId: '67681234567890abcdef0001', role: 'fan' },
      { expiresIn: '-1s' }
    );

    expect(() => verifyAccessToken(expiredToken)).toThrowError(ApiError);
    try {
      verifyAccessToken(expiredToken);
    } catch (err) {
      expect(err).toMatchObject({ statusCode: 401, code: 'TOKEN_EXPIRED' });
    }
  });

  it('rejects tampered/invalid JWT tokens with INVALID_TOKEN', () => {
    expect(() => verifyAccessToken('not.a.valid.jwt')).toThrowError(ApiError);
    try {
      verifyAccessToken('not.a.valid.jwt');
    } catch (err) {
      expect(err).toMatchObject({ statusCode: 401, code: 'INVALID_TOKEN' });
    }
  });

  it('authenticate extracts Bearer token and attaches req.auth', () => {
    const token = signAccessToken({ userId: '67681234567890abcdef0002', role: 'admin' });
    const req = { headers: { authorization: `Bearer ${token}` } } as AuthenticatedRequest;
    const res = {} as Response;
    const next = vi.fn() as NextFunction;

    authenticate(req, res, next);
    expect(next).toHaveBeenCalledWith();
    expect(req.auth).toEqual({ userId: '67681234567890abcdef0002', role: 'admin' });
  });

  it('authenticate rejects missing or malformed Authorization headers', () => {
    const res = {} as Response;

    const missingNext = vi.fn();
    authenticate({ headers: {} } as AuthenticatedRequest, res, missingNext);
    expect(missingNext.mock.calls[0]?.[0]).toMatchObject({
      statusCode: 401,
      code: 'TOKEN_MISSING',
    });

    const malformedNext = vi.fn();
    authenticate(
      { headers: { authorization: 'Basic abc123' } } as AuthenticatedRequest,
      res,
      malformedNext
    );
    expect(malformedNext.mock.calls[0]?.[0]).toMatchObject({
      statusCode: 401,
      code: 'INVALID_AUTH_HEADER',
    });
  });

  it('authorize permits allowed roles and blocks unauthorized roles with 403', () => {
    const res = {} as Response;
    const adminGuard = authorize('admin');

    const unauthNext = vi.fn();
    adminGuard({} as AuthenticatedRequest, res, unauthNext);
    expect(unauthNext.mock.calls[0]?.[0]).toMatchObject({
      statusCode: 401,
      code: 'UNAUTHORIZED',
    });

    const fanNext = vi.fn();
    adminGuard({ auth: { userId: 'u1', role: 'fan' } } as AuthenticatedRequest, res, fanNext);
    expect(fanNext.mock.calls[0]?.[0]).toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });

    const adminNext = vi.fn();
    adminGuard({ auth: { userId: 'u2', role: 'admin' } } as AuthenticatedRequest, res, adminNext);
    expect(adminNext).toHaveBeenCalledWith();
  });
});
