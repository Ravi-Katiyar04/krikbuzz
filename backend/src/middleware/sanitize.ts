import type { NextFunction, Request, Response } from 'express';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const isDangerousKey = (key: string): boolean => {
  return FORBIDDEN_KEYS.has(key) || key.startsWith('$') || key.includes('.');
};

const isNonPlainBuiltIn = (value: object): boolean => {
  return (
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value)
  );
};

const sanitizeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }

  if (value !== null && typeof value === 'object') {
    if (isNonPlainBuiltIn(value)) {
      return value;
    }

    const cleaned: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (isDangerousKey(key)) {
        continue;
      }
      cleaned[key] = sanitizeValue((value as Record<string, unknown>)[key]);
    }
    return cleaned;
  }

  return value;
};

/**
 * Strips MongoDB operator keys (`$*`, keys containing `.`) and prototype-pollution
 * keys (`__proto__`, `constructor`, `prototype`) recursively from `req.body`.
 * Query and path parameters are validated strictly by Zod schemas at route level.
 */
export const sanitizeRequest = (req: Request, _res: Response, next: NextFunction): void => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  next();
};

export const sanitizeObjectForTest = sanitizeValue;
