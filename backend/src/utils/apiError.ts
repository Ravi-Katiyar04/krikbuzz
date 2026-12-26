export interface ErrorDetail {
  field?: string;
  message: string;
}

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: ErrorDetail[];
  public readonly isOperational: boolean;

  constructor(
    statusCode: number,
    message: string,
    options?: {
      code?: string;
      details?: ErrorDetail[];
      isOperational?: boolean;
    }
  ) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = options?.code ?? 'API_ERROR';
    this.details = options?.details;
    this.isOperational = options?.isOperational ?? true;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message: string, details?: ErrorDetail[]): ApiError {
    return new ApiError(400, message, { code: 'BAD_REQUEST', details });
  }

  static unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED'): ApiError {
    return new ApiError(401, message, { code });
  }

  static forbidden(message = 'Insufficient permissions'): ApiError {
    return new ApiError(403, message, { code: 'FORBIDDEN' });
  }

  static notFound(message = 'Resource not found'): ApiError {
    return new ApiError(404, message, { code: 'NOT_FOUND' });
  }

  static conflict(message: string, details?: ErrorDetail[]): ApiError {
    return new ApiError(409, message, { code: 'CONFLICT', details });
  }

  static unprocessableEntity(
    message: string,
    code = 'UNPROCESSABLE_ENTITY',
    details?: ErrorDetail[]
  ): ApiError {
    return new ApiError(422, message, { code, details });
  }

  static tooManyRequests(message: string, code = 'RATE_LIMIT_EXCEEDED'): ApiError {
    return new ApiError(429, message, { code });
  }

  static serviceUnavailable(message = 'Database service is currently unavailable'): ApiError {
    return new ApiError(503, message, { code: 'SERVICE_UNAVAILABLE' });
  }
}
