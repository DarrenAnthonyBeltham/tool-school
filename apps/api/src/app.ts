import { AppError } from '@tool-school/shared';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { env } from './env';
import { auth } from './lib/auth';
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

  app.use(
    '/api/*',
    cors({
      origin: normalizedOrigin,
      allowHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
      exposeHeaders: [
        'X-Request-Id',
        'X-RateLimit-Limit',
        'X-RateLimit-Remaining',
        'X-RateLimit-Reset',
        'X-Quota-Remaining',
        'X-Quota-Reset',
        'X-Plan-Tier',
        'X-Rag-TopK'
      ],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      credentials: true
    })
  );

  app.route('/api/webhooks', webhookRoutes);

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