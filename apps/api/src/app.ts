import { AppError } from '@tool-school/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { timeout } from 'hono/timeout';
import { env, resolveAllowedCorsOrigins } from './env';
import { auth } from './lib/auth';
import { enforceFixedWindowRateLimit, extractClientIp } from './lib/rate-limit';
import { sessionMiddleware } from './middleware/auth';
import { errorHandler } from './middleware/error-handler';
import { requestContextMiddleware } from './middleware/request-context';
import { adminRoutes } from './routes/admin';
import { aiRoutes } from './routes/ai';
import { analyticsRoutes } from './routes/analytics';
import { billingRoutes } from './routes/billing';
import { certificateRoutes } from './routes/certificates';
import { checkoutRoutes } from './routes/checkout';
import { courseRoutes } from './routes/courses';
import { healthRoutes } from './routes/health';
import { labRoutes } from './routes/labs';
import { learnRoutes } from './routes/learn';
import {
  notificationRoutes,
  publicNotificationRoutes
} from './routes/notifications';
import { reviewRoutes } from './routes/reviews';
import { studioRoutes } from './routes/studio';
import { webhookRoutes } from './routes/webhooks';
import type { AppBindings } from './types';

export function createApp() {
  const app = new Hono<AppBindings>({ strict: false });
  const allowedOrigins = new Set(resolveAllowedCorsOrigins(env));

  app.use('*', requestContextMiddleware);
  app.use(
    '*',
    secureHeaders({
      xContentTypeOptions: 'nosniff',
      xFrameOptions: 'DENY',
      referrerPolicy: 'strict-origin-when-cross-origin',
      strictTransportSecurity:
        env.NODE_ENV === 'production'
          ? 'max-age=63072000; includeSubDomains; preload'
          : false
    })
  );

  app.use(
    '/api/*',
    bodyLimit({
      maxSize: 512 * 1024,
      onError: () => {
        throw new AppError(
          'VALIDATION_ERROR',
          413,
          'Request payload exceeds maximum allowed size of 512KB'
        );
      }
    })
  );

  app.use(
    '/api/*',
    cors({
      origin: (origin) => {
        if (!origin) {
          return undefined;
        }
        const normalized = origin.replace(/\/+$/, '');
        return allowedOrigins.has(normalized) ? origin : undefined;
      },
      allowHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Idempotency-Key'],
      exposeHeaders: [
        'X-Request-Id',
        'X-RateLimit-Limit',
        'X-RateLimit-Remaining',
        'X-RateLimit-Reset',
        'X-Quota-Remaining',
        'X-Quota-Reset',
        'X-Plan-Tier',
        'X-Rag-TopK',
        'X-Thread-Id',
        'Retry-After'
      ],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      credentials: true,
      maxAge: 600
    })
  );

  const apiTimeoutMiddleware = timeout(
    env.API_REQUEST_TIMEOUT_MS,
    (c) =>
      new HTTPException(504, {
        message: 'The request timed out before completing. Please retry.',
        res: c.json(
          {
            error: {
              code: 'INTERNAL_ERROR',
              message: 'The request timed out before completing. Please retry.',
              requestId: c.get('requestId')
            }
          },
          504
        )
      })
  );

  app.use('/api/*', async (c, next) => {
    if (c.req.path.startsWith('/api/ai/')) {
      await next();
      return;
    }
    return apiTimeoutMiddleware(c, next);
  });

  app.use('/api/webhooks/*', async (c, next) => {
    if (c.req.method !== 'OPTIONS') {
      const ip = extractClientIp(c.req.raw.headers);
      await enforceFixedWindowRateLimit({
        key: `ts:webhook:rl:${ip}`,
        limit: 120,
        windowSeconds: 60,
        message: 'Too many webhook requests from this IP.'
      });
    }
    await next();
  });

  app.route('/api/webhooks', webhookRoutes);

  app.use('/api/*', async (c, next) => {
    if (
      c.req.method !== 'OPTIONS' &&
      !c.req.path.startsWith('/api/webhooks/') &&
      env.NODE_ENV !== 'test'
    ) {
      const ip = extractClientIp(c.req.raw.headers);
      const status = await enforceFixedWindowRateLimit({
        key: `ts:api:global:rl:${ip}`,
        limit: env.API_GLOBAL_RATE_LIMIT_PER_MIN,
        windowSeconds: 60,
        message: 'Too many requests from this IP. Please slow down and try again shortly.'
      });
      c.header('X-RateLimit-Limit', String(status.limit));
      c.header('X-RateLimit-Remaining', String(status.remaining));
      c.header(
        'X-RateLimit-Reset',
        new Date(Date.now() + status.resetSeconds * 1000).toISOString()
      );
    }
    await next();
  });

  app.use('/api/auth/*', async (c, next) => {
    if (c.req.method === 'POST') {
      const ip = extractClientIp(c.req.raw.headers);
      await enforceFixedWindowRateLimit({
        key: `ts:auth:rl:${ip}`,
        limit: 60,
        windowSeconds: 60,
        message: 'Too many authentication requests from this IP. Please retry in a minute.'
      });
    }
    await next();
  });

  app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));

  app.use('/api/*', sessionMiddleware);

  app.route('/', healthRoutes);
  app.route('/api/courses', courseRoutes);
  app.route('/api/reviews', reviewRoutes);
  app.route('/api/labs', labRoutes);
  app.route('/api/certificates', certificateRoutes);
  app.route('/api/notifications/unsubscribe', publicNotificationRoutes);
  app.route('/api/notifications', notificationRoutes);
  app.route('/api/analytics', analyticsRoutes);
  app.route('/api/admin', adminRoutes);
  app.route('/api/studio', studioRoutes);
  app.route('/api/learn', learnRoutes);
  app.route('/api/checkout', checkoutRoutes);
  app.route('/api/billing', billingRoutes);
  app.route('/api/ai', aiRoutes);

  app.notFound(() => {
    throw new AppError('NOT_FOUND', 404, 'The requested endpoint does not exist');
  });

  app.onError(errorHandler);

  return app;
}