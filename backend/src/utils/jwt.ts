import jwt, { type SignOptions } from 'jsonwebtoken';
import { env, getJwtSecret } from '../config/env.js';
import type { UserRole } from '../models/index.js';
import { ApiError } from './apiError.js';

export const JWT_ISSUER = 'krikbuzz-live';
export const JWT_AUDIENCE = 'krikbuzz-live-api';

export interface AuthTokenPayload {
  userId: string;
  role: UserRole;
}

interface RawJwtPayload {
  sub?: unknown;
  role?: unknown;
}

const isUserRole = (value: unknown): value is UserRole => value === 'fan' || value === 'admin';

export const signAccessToken = (
  payload: AuthTokenPayload,
  options?: Pick<SignOptions, 'expiresIn'>
): string => {
  const secret = getJwtSecret();
  const signOptions: SignOptions = {
    algorithm: 'HS256',
    subject: payload.userId,
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    expiresIn: (options?.expiresIn ?? env.jwtExpiresIn) as SignOptions['expiresIn'],
  };

  return jwt.sign({ role: payload.role }, secret, signOptions);
};

export const verifyAccessToken = (token: string): AuthTokenPayload => {
  const secret = getJwtSecret();

  try {
    const decoded = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    }) as RawJwtPayload;

    if (typeof decoded.sub !== 'string' || decoded.sub.length === 0 || !isUserRole(decoded.role)) {
      throw ApiError.unauthorized('Invalid authentication token payload', 'INVALID_TOKEN');
    }

    return {
      userId: decoded.sub,
      role: decoded.role,
    };
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error instanceof jwt.TokenExpiredError) {
      throw ApiError.unauthorized('Authentication token has expired', 'TOKEN_EXPIRED');
    }
    throw ApiError.unauthorized('Invalid authentication token', 'INVALID_TOKEN');
  }
};
