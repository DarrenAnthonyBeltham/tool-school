const RETRYABLE_STATUS_CODES = new Set([408, 429, 502, 503, 504]);
const MAX_BACKOFF_MS = 5_000;

export interface FetchWithRetryInit extends RequestInit {
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
}

function parseRetryAfterMs(response: Response): number | null {
  const raw = response.headers.get('retry-after');
  if (!raw) {
    return null;
  }
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1_000, MAX_BACKOFF_MS);
  }
  return null;
}

function computeBackoffMs(attempt: number, baseDelayMs: number): number {
  const capped = Math.min(baseDelayMs * 2 ** attempt, MAX_BACKOFF_MS);
  return Math.round(capped * (0.5 + Math.random() * 0.5));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isCallerAbort(signal: AbortSignal | null | undefined): boolean {
  return Boolean(signal?.aborted);
}

export async function fetchWithTimeoutAndRetry(
  url: string,
  init: FetchWithRetryInit = {}
): Promise<Response> {
  const {
    timeoutMs = 15_000,
    maxRetries = 0,
    baseDelayMs = 300,
    signal: callerSignal,
    ...requestInit
  } = init;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const combinedSignal = callerSignal
      ? AbortSignal.any([callerSignal, timeoutSignal])
      : timeoutSignal;

    try {
      const response = await fetch(url, {
        ...requestInit,
        signal: combinedSignal
      });

      if (
        attempt < maxRetries &&
        RETRYABLE_STATUS_CODES.has(response.status)
      ) {
        const delayMs =
          parseRetryAfterMs(response) ?? computeBackoffMs(attempt, baseDelayMs);
        await response.body?.cancel().catch(() => undefined);
        await sleep(delayMs);
        continue;
      }

      return response;
    } catch (error) {
      lastError = error;
      if (isCallerAbort(callerSignal) || attempt >= maxRetries) {
        throw error;
      }
      await sleep(computeBackoffMs(attempt, baseDelayMs));
    }
  }

  throw lastError ?? new Error(`Request to ${url} failed after retries`);
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 15_000
): Promise<Response> {
  return fetchWithTimeoutAndRetry(url, {
    ...init,
    timeoutMs,
    maxRetries: 0
  });
}
