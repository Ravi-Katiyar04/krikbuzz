import type { NextFunction, Request, Response } from 'express';
import { type ZodError, type ZodType } from 'zod';
import { ApiError } from '../utils/apiError.js';

interface ValidationSchemas {
  params?: ZodType;
  query?: ZodType;
  body?: ZodType;
}

export interface ValidatedRequest<
  TParams = unknown,
  TQuery = unknown,
  TBody = unknown,
> extends Request {
  validated?: {
    params: TParams;
    query: TQuery;
    body: TBody;
  };
}

export const validate = (schemas: ValidationSchemas) => {
  return (req: ValidatedRequest, _res: Response, next: NextFunction): void => {
    const details: { field?: string; message: string }[] = [];

    const parsedParams = schemas.params ? schemas.params.safeParse(req.params) : null;
    const parsedQuery = schemas.query ? schemas.query.safeParse(req.query) : null;
    const parsedBody = schemas.body ? schemas.body.safeParse(req.body) : null;

    const collectIssues = (source: string, error: ZodError) => {
      for (const issue of error.issues) {
        const path = issue.path.length > 0 ? `${source}.${issue.path.join('.')}` : source;
        details.push({ field: path, message: issue.message });
      }
    };

    if (parsedParams && !parsedParams.success) collectIssues('params', parsedParams.error);
    if (parsedQuery && !parsedQuery.success) collectIssues('query', parsedQuery.error);
    if (parsedBody && !parsedBody.success) collectIssues('body', parsedBody.error);

    if (details.length > 0) {
      next(new ApiError(400, 'Invalid request parameters', { code: 'VALIDATION_ERROR', details }));
      return;
    }

    req.validated = {
      params: parsedParams?.success ? parsedParams.data : req.params,
      query: parsedQuery?.success ? parsedQuery.data : req.query,
      body: parsedBody?.success ? parsedBody.data : req.body,
    };

    next();
  };
};
