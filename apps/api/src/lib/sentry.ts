import * as Sentry from '@sentry/node';
import { env } from '../env';

let initialized = false;

export function initApiSentry(
  serviceName: 'tool-school-api' | 'tool-school-worker'
): void {
  if (
    initialized ||
    !env.SENTRY_DSN ||
    env.SENTRY_DSN.trim().length === 0 ||
    env.SENTRY_DSN.includes('replace-me')
  ) {
    return;
  }

  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
    tracesSampleRate: env.NODE_ENV === 'production' ? 0.2 : 1.0,
    initialScope: {
      tags: { service: serviceName }
    }
  });

  initialized = true;
}

export function captureApiException(
  error: unknown,
  context?: Record<string, unknown>
): void {
  if (!initialized) {
    return;
  }

  Sentry.withScope((scope) => {
    if (context) {
      scope.setContext('request', context);
    }
    Sentry.captureException(error);
  });
}

export async function flushApiSentry(): Promise<void> {
  if (!initialized) {
    return;
  }
  await Sentry.flush(2000);
}