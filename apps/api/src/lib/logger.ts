import pino from 'pino';
import { env } from '../env';

export const rootLogger = pino({
  level: env.LOG_LEVEL,
  base: {
    service: 'tool-school-api',
    env: env.NODE_ENV
  },
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'headers.authorization',
      'headers.cookie',
      '*.password',
      '*.token',
      '*.accessToken',
      '*.refreshToken',
      '*.apiKey',
      '*.secret',
      '*.signatureKey'
    ],
    censor: '[REDACTED]'
  }
});