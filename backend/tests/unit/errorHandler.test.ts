import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { errorHandler } from '../../src/middleware/errorHandler.js';
import { ApiError } from '../../src/utils/apiError.js';

const createMockResponse = () => {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
};

describe('errorHandler middleware', () => {
  const req = {} as Request;
  const next = vi.fn() as NextFunction;

  it('handles ApiError instances with status code and code', () => {
    const res = createMockResponse();
    errorHandler(ApiError.notFound('Match not found'), req, res, next);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: 'NOT_FOUND',
        message: 'Match not found',
      },
    });
  });

  it('handles ZodError as 400 VALIDATION_ERROR', () => {
    const res = createMockResponse();
    const parsed = z.object({ seq: z.number().int() }).safeParse({ seq: 'bad' });
    expect(parsed.success).toBe(false);

    if (!parsed.success) {
      errorHandler(parsed.error, req, res, next);
    }

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({ code: 'VALIDATION_ERROR' }),
      })
    );
  });

  it('handles Mongoose CastError as 400 INVALID_IDENTIFIER', () => {
    const res = createMockResponse();
    const err = new mongoose.Error.CastError('ObjectId', 'invalid-id', '_id');
    errorHandler(err, req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: 'INVALID_IDENTIFIER',
        message: 'Invalid value for _id',
      },
    });
  });

  it('handles MongoDB duplicate key (11000) as 409 DUPLICATE_KEY', () => {
    const res = createMockResponse();
    const dupErr = Object.assign(new Error('E11000 duplicate key'), {
      code: 11000,
      keyValue: { matchId: 'demo', seq: 5 },
    });
    errorHandler(dupErr, req, res, next);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: 'DUPLICATE_KEY',
        message: 'Duplicate value for field(s): matchId, seq',
      },
    });
  });

  it('handles unknown errors as 500 without leaking internals', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = createMockResponse();
    errorHandler(new Error('Sensitive stack detail'), req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Internal Server Error',
      },
    });
    spy.mockRestore();
  });
});
