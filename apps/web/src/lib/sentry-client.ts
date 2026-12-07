'use client';

import * as Sentry from '@sentry/browser';

let clientInitialized = false;

export function captureWebException(error: Error & { digest?: string }): void {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn || dsn.trim().length === 0 || dsn.includes('replace-me')) {
    return;
  }

  if (!clientInitialized) {
    Sentry.init({
      dsn,
      environment: process.env.NODE_ENV,
      tracesSampleRate: 0.2
    });
    clientInitialized = true;
  }

  Sentry.captureException(error, {
    extra: error.digest ? { digest: error.digest } : undefined
  });
}