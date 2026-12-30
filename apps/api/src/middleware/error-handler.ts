import { AppError } from '@tool-school/shared';
import type { ErrorHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { captureApiException } from '../lib/sentry';
import type { AppBindings } from '../types';

export const errorHandler: ErrorHandler<AppBindings> = (err, c) => {
  const requestId = c.get('requestId');
  const logger = c.get('logger');

  if (err instanceof HTTPException) {
    if (err.status >= 500) {
      logger.warn({ statusCode: err.status, message: err.message }, 'http_exception_5xx');
    }
    return err.getResponse();
  }

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error({ err, code: err.code }, 'application_error_5xx');
      captureApiException(err, {
        requestId,
        code: err.code,
        method: c.req.method,
        path: c.req.path
      });
    } else {
      logger.warn({ code: err.code, message: err.message }, 'application_error_4xx');
    }

    if (
      err.code === 'RATE_LIMITED' &&
      typeof err.details?.retryAfterSec === 'number' &&
      Number.isFinite(err.details.retryAfterSec)
    ) {
      c.header(
        'Retry-After',
        String(Math.max(1, Math.ceil(err.details.retryAfterSec)))
      );
    }

    return c.json(
      {
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
          requestId
        }
      },
      err.statusCode as ContentfulStatusCode
    );
  }

  logger.error({ err }, 'unhandled_server_error');
  captureApiException(err, {
    requestId,
    method: c.req.method,
    path: c.req.path
  });

  return c.json(
    {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected internal error occurred',
        requestId
      }
    },
    500
  );
};