import { AppError } from '@tool-school/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { env } from './env';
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
  const normalizedOrigin = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');

  app.use('*', requestContextMiddleware);
  app.use('*', secureHeaders());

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
      origin: normalizedOrigin,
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

  app.route('/api/webhooks', webhookRoutes);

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