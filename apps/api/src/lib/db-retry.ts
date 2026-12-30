import { rootLogger } from './logger';

const RETRYABLE_PG_CODES = new Set([
  '40P01', // deadlock_detected
  '40001', // serialization_failure
  '55P03' // lock_not_available
]);

export function extractPgErrorCode(error: unknown): string | null {
  const visited = new Set<object>();
  let current: unknown = error;

  while (current && typeof current === 'object') {
    if (visited.has(current)) {
      break;
    }
    visited.add(current);

    const record = current as { code?: unknown; cause?: unknown };
    if (typeof record.code === 'string' && record.code.length > 0) {
      return record.code;
    }
    current = record.cause;
  }

  return null;
}

export function isRetryableDbError(error: unknown): boolean {
  const code = extractPgErrorCode(error);
  return code !== null && RETRYABLE_PG_CODES.has(code);
}

export interface DbRetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  operation?: string;
}

export async function withDbRetry<T>(
  fn: () => Promise<T>,
  options: DbRetryOptions = {}
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const baseDelayMs = options.baseDelayMs ?? 40;
  const maxDelayMs = options.maxDelayMs ?? 600;

  let attempt = 0;
  while (true) {
    attempt += 1;
    try {
      return await fn();
    } catch (error) {
      if (!isRetryableDbError(error) || attempt >= maxAttempts) {
        throw error;
      }

      const pgCode = extractPgErrorCode(error);
      const exponential = Math.min(baseDelayMs * 2 ** (attempt - 1), maxDelayMs);
      const delayMs = Math.round(exponential * (0.5 + Math.random() * 0.5));

      rootLogger.warn(
        {
          operation: options.operation ?? 'db_transaction',
          pgCode,
          attempt,
          maxAttempts,
          delayMs
        },
        'db_transient_lock_retry'
      );

      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
