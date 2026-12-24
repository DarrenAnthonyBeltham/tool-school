import { AppError } from '@tool-school/shared';
import { redis } from './redis';

const DEFAULT_LOCK_TTL_SECONDS = 60;
const DEFAULT_RESULT_TTL_SECONDS = 600;
const MAX_FALLBACK_ENTRIES = 2_000;
const MIN_KEY_LENGTH = 8;
const MAX_KEY_LENGTH = 128;

interface StoredIdempotencyRecord {
  status: 'IN_PROGRESS' | 'COMPLETED';
  statusCode?: number;
  body?: unknown;
  expiresAtMs?: number;
}

export type BeginIdempotencyResult =
  | { state: 'ACQUIRED'; storageKey: string }
  | { state: 'REPLAY'; storageKey: string; statusCode: number; body: unknown };

const fallbackStore = new Map<string, StoredIdempotencyRecord>();

function pruneFallbackStore(nowMs: number): void {
  if (fallbackStore.size < MAX_FALLBACK_ENTRIES) {
    return;
  }
  for (const [k, v] of fallbackStore) {
    if (v.expiresAtMs !== undefined && v.expiresAtMs <= nowMs) {
      fallbackStore.delete(k);
    }
  }
  while (fallbackStore.size >= MAX_FALLBACK_ENTRIES) {
    const oldestKey = fallbackStore.keys().next().value;
    if (!oldestKey) {
      break;
    }
    fallbackStore.delete(oldestKey);
  }
}

export function normalizeIdempotencyKey(rawKey: string | undefined | null): string | null {
  if (!rawKey) {
    return null;
  }
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length < MIN_KEY_LENGTH || trimmed.length > MAX_KEY_LENGTH) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Idempotency-Key must be between ${MIN_KEY_LENGTH} and ${MAX_KEY_LENGTH} characters`
    );
  }
  return trimmed;
}

function buildStorageKey(scope: string, key: string): string {
  return `ts:idem:${scope}:${key}`;
}

export async function beginIdempotentRequest(params: {
  scope: string;
  key: string;
  lockTtlSeconds?: number;
}): Promise<BeginIdempotencyResult> {
  const storageKey = buildStorageKey(params.scope, params.key);
  const lockTtlSeconds = params.lockTtlSeconds ?? DEFAULT_LOCK_TTL_SECONDS;
  const inProgressPayload = JSON.stringify({ status: 'IN_PROGRESS' });

  try {
    const acquired = await redis.set(
      storageKey,
      inProgressPayload,
      'EX',
      lockTtlSeconds,
      'NX'
    );
    if (acquired === 'OK') {
      return { state: 'ACQUIRED', storageKey };
    }

    const existingRaw = await redis.get(storageKey);
    if (!existingRaw) {
      const retried = await redis.set(
        storageKey,
        inProgressPayload,
        'EX',
        lockTtlSeconds,
        'NX'
      );
      if (retried === 'OK') {
        return { state: 'ACQUIRED', storageKey };
      }
      throw new AppError(
        'CONFLICT',
        409,
        'An identical request with this Idempotency-Key is already in progress'
      );
    }

    const parsed = JSON.parse(existingRaw) as StoredIdempotencyRecord;
    if (parsed.status === 'COMPLETED' && typeof parsed.statusCode === 'number') {
      return {
        state: 'REPLAY',
        storageKey,
        statusCode: parsed.statusCode,
        body: parsed.body
      };
    }

    throw new AppError(
      'CONFLICT',
      409,
      'An identical request with this Idempotency-Key is already in progress'
    );
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
  }

  const nowMs = Date.now();
  const existing = fallbackStore.get(storageKey);
  if (existing && (existing.expiresAtMs === undefined || existing.expiresAtMs > nowMs)) {
    if (existing.status === 'COMPLETED' && typeof existing.statusCode === 'number') {
      return {
        state: 'REPLAY',
        storageKey,
        statusCode: existing.statusCode,
        body: existing.body
      };
    }
    throw new AppError(
      'CONFLICT',
      409,
      'An identical request with this Idempotency-Key is already in progress'
    );
  }

  pruneFallbackStore(nowMs);
  fallbackStore.set(storageKey, {
    status: 'IN_PROGRESS',
    expiresAtMs: nowMs + lockTtlSeconds * 1_000
  });
  return { state: 'ACQUIRED', storageKey };
}

export async function completeIdempotentRequest(params: {
  storageKey: string;
  statusCode: number;
  body: unknown;
  ttlSeconds?: number;
}): Promise<void> {
  const ttlSeconds = params.ttlSeconds ?? DEFAULT_RESULT_TTL_SECONDS;
  const record: StoredIdempotencyRecord = {
    status: 'COMPLETED',
    statusCode: params.statusCode,
    body: params.body
  };

  try {
    await redis.set(params.storageKey, JSON.stringify(record), 'EX', ttlSeconds);
    return;
  } catch {
    const nowMs = Date.now();
    pruneFallbackStore(nowMs);
    fallbackStore.set(params.storageKey, {
      ...record,
      expiresAtMs: nowMs + ttlSeconds * 1_000
    });
  }
}

export async function releaseIdempotentRequest(storageKey: string): Promise<void> {
  fallbackStore.delete(storageKey);
  try {
    await redis.del(storageKey);
  } catch {
    return;
  }
}
