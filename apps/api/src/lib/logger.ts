import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

export interface RequestWithContext extends Request {
  requestId?: string;
}

export function logInfo(event: string, meta: Record<string, unknown> = {}) {
  console.log(
    JSON.stringify({
      level: 'info',
      timestamp: new Date().toISOString(),
      event,
      ...meta,
    })
  );
}

export function logError(event: string, meta: Record<string, unknown> = {}) {
  console.error(
    JSON.stringify({
      level: 'error',
      timestamp: new Date().toISOString(),
      event,
      ...meta,
    })
  );
}

export function requestContextMiddleware(req: RequestWithContext, res: Response, next: NextFunction) {
  const requestId = (req.headers['x-request-id'] as string) || crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  const start = Date.now();
  res.on('finish', () => {
    logInfo('http_request', {
      requestId,
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - start,
    });
  });
  next();
}
