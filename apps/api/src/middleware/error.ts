import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { logError, RequestWithContext } from '../lib/logger';

export class AppError extends Error {
  statusCode: number;
  code: string;
  constructor(statusCode: number, message: string, code = 'BAD_REQUEST') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function errorHandler(err: unknown, req: RequestWithContext, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      requestId: req.requestId,
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: err.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
      requestId: req.requestId,
    });
  }

  logError('unhandled_api_error', {
    requestId: req.requestId,
    message: err instanceof Error ? err.message : 'Unknown error',
  });

  return res.status(500).json({
    error: 'An internal server error occurred',
    code: 'INTERNAL_ERROR',
    requestId: req.requestId,
  });
}

export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
