import { describe, expect, it } from 'vitest';
import { resolveAllowedCorsOrigins, resolveDbSslRejectUnauthorized } from '../env';
import { extractPgErrorCode, isRetryableDbError, withDbRetry } from './db-retry';

describe('db-retry deadlock & lock recovery', () => {
  it('extracts PostgreSQL codes from both direct errors and Drizzle-wrapped cause objects', () => {
    expect(extractPgErrorCode({ code: '40P01' })).toBe('40P01');
    expect(extractPgErrorCode({ cause: { code: '40001' } })).toBe('40001');
    expect(extractPgErrorCode(new Error('plain error'))).toBeNull();
    expect(isRetryableDbError({ code: '40P01' })).toBe(true);
    expect(isRetryableDbError({ cause: { code: '55P03' } })).toBe(true);
    expect(isRetryableDbError({ code: '23505' })).toBe(false);
  });

  it('retries transient deadlock errors and resolves when a subsequent attempt succeeds', async () => {
    let attempts = 0;
    const result = await withDbRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          throw { cause: { code: '40P01' } };
        }
        return 'settled';
      },
      { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 5, operation: 'test_deadlock' }
    );

    expect(result).toBe('settled');
    expect(attempts).toBe(3);
  });

  it('does not retry non-transient errors such as unique constraint violations', async () => {
    let attempts = 0;
    await expect(
      withDbRetry(
        async () => {
          attempts += 1;
          throw { code: '23505', message: 'duplicate key' };
        },
        { maxAttempts: 3, baseDelayMs: 1 }
      )
    ).rejects.toMatchObject({ code: '23505' });

    expect(attempts).toBe(1);
  });

  it('walks deeply nested cause chains and tolerates cyclic causes', () => {
    const deepest = { cause: { cause: { cause: { code: '40001' } } } };
    expect(extractPgErrorCode(deepest)).toBe('40001');
    expect(isRetryableDbError(deepest)).toBe(true);

    const cyclic: { cause?: unknown; code?: string } = {};
    cyclic.cause = cyclic;
    expect(extractPgErrorCode(cyclic)).toBeNull();
    expect(isRetryableDbError(cyclic)).toBe(false);
  });

  it('throws after exhausting maxAttempts on persistent transient errors', async () => {
    let attempts = 0;
    await expect(
      withDbRetry(
        async () => {
          attempts += 1;
          throw { cause: { code: '40P01' } };
        },
        { maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 2, operation: 'test_exhaustion' }
      )
    ).rejects.toMatchObject({ cause: { code: '40P01' } });
    expect(attempts).toBe(2);
  });

  it('does not retry statement timeout or connection errors', () => {
    expect(isRetryableDbError({ code: '57014' })).toBe(false);
    expect(isRetryableDbError({ code: '53300' })).toBe(false);
  });
});

describe('env security helpers', () => {
  it('defaults DB TLS certificate verification to true in production and false in dev', () => {
    expect(
      resolveDbSslRejectUnauthorized({
        NODE_ENV: 'production',
        DB_SSL_REJECT_UNAUTHORIZED: undefined
      })
    ).toBe(true);
    expect(
      resolveDbSslRejectUnauthorized({
        NODE_ENV: 'development',
        DB_SSL_REJECT_UNAUTHORIZED: undefined
      })
    ).toBe(false);
    expect(
      resolveDbSslRejectUnauthorized({
        NODE_ENV: 'production',
        DB_SSL_REJECT_UNAUTHORIZED: false
      })
    ).toBe(false);
  });

  it('normalizes and deduplicates multi-origin CORS allowlists', () => {
    const origins = resolveAllowedCorsOrigins({
      NEXT_PUBLIC_APP_URL: 'https://toolschool.dev/',
      CORS_ALLOWED_ORIGINS:
        'https://staging.toolschool.dev/, https://toolschool.dev , https://preview.toolschool.dev'
    });
    expect(origins).toEqual([
      'https://toolschool.dev',
      'https://staging.toolschool.dev',
      'https://preview.toolschool.dev'
    ]);
  });
});
