import { randomUUID } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import { rootLogger } from '../lib/logger';
import type { AppBindings } from '../types';

export const requestContextMiddleware: MiddlewareHandler<AppBindings> = async (c, next) => {
  const incomingId = c.req.header('x-request-id');
  const requestId = incomingId && incomingId.trim().length > 0 ? incomingId.trim() : randomUUID();
  const startedAt = Date.now();
  const logger = rootLogger.child({
    requestId,
    method: c.req.method,
    path: c.req.path
  });

  c.set('requestId', requestId);
  c.set('logger', logger);
  c.header('x-request-id', requestId);

  await next();

  logger.info(
    {
      statusCode: c.res.status,
      durationMs: Date.now() - startedAt
    },
    'http_request_completed'
  );
};