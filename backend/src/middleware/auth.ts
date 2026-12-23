import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../models/index.js';
import { ApiError } from '../utils/apiError.js';
import { type AuthTokenPayload, verifyAccessToken } from '../utils/jwt.js';

export interface AuthenticatedRequest extends Request {
  auth?: AuthTokenPayload;
}

const extractBearerToken = (authorizationHeader: string | undefined): string => {
  if (!authorizationHeader) {
    throw ApiError.unauthorized('Authorization header is missing', 'TOKEN_MISSING');
  }

  const parts = authorizationHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
    throw ApiError.unauthorized(
      'Authorization header must follow the format: Bearer <token>',
      'INVALID_AUTH_HEADER'
    );
  }

  return parts[1];
};

export const authenticate = (
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void => {
  try {
    const token = extractBearerToken(req.headers.authorization);
    req.auth = verifyAccessToken(token);
    next();
  } catch (error) {
    next(error);
  }
};

export const authorize = (...allowedRoles: UserRole[]) => {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(ApiError.unauthorized('Authentication required', 'UNAUTHORIZED'));
      return;
    }

    if (!allowedRoles.includes(req.auth.role)) {
      next(ApiError.forbidden('You do not have permission to perform this action'));
      return;
    }

    next();
  };
};

export const requireRole = authorize;
