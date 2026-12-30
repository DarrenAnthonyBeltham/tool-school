import { AppError } from '@tool-school/shared';
import { describe, expect, it } from 'vitest';
import {
  consumeInMemorySlidingWindow,
  consumeMonthlyQuotaSlot,
  consumeSlidingWindowRateLimit,
  enforceFixedWindowRateLimit,
  evaluateMonthlyQuota,
  extractClientIp,
  releaseMonthlyQuotaSlot,
  type RedisEvalLike
} from './rate-limit';

function createInMemorySlidingWindowRedis(): RedisEvalLike {
  const store = new Map<string, Array<{ score: number; member: string }>>();

  return {
    async eval(_script, _numKeys, ...args) {
      const key = String(args[0]);
      const nowMs = Number(args[1]);
      const windowMs = Number(args[2]);
      const maxRequests = Number(args[3]);
      const member = String(args[4]);

      const entries = (store.get(key) ?? []).filter(
        (item) => item.score > nowMs - windowMs
      );

      if (entries.length >= maxRequests) {
        store.set(key, entries);
        const oldestScore = entries[0]?.score ?? nowMs;
        return [0, entries.length, oldestScore + windowMs];
      }

      entries.push({ score: nowMs, member });
      entries.sort((a, b) => a.score - b.score);
      store.set(key, entries);

      return [1, entries.length, nowMs + windowMs];
    }
  };
}

describe('Redis sliding-window rate limiter', () => {
  it('blocks requests above limit and recovers after window expiry', async () => {
    const client = createInMemorySlidingWindowRedis();
    const baseMs = 1_700_000_000_000;

    const r1 = await consumeSlidingWindowRateLimit({
      client,
      key: 'ts:rl:ai:user-1',
      limit: 2,
      windowMs: 60_000,
      nowMs: baseMs
    });
    const r2 = await consumeSlidingWindowRateLimit({
      client,
      key: 'ts:rl:ai:user-1',
      limit: 2,
      windowMs: 60_000,
      nowMs: baseMs + 1000
    });
    const r3 = await consumeSlidingWindowRateLimit({
      client,
      key: 'ts:rl:ai:user-1',
      limit: 2,
      windowMs: 60_000,
      nowMs: baseMs + 2000
    });

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
    expect(r3.remaining).toBe(0);

    const afterExpiry = await consumeSlidingWindowRateLimit({
      client,
      key: 'ts:rl:ai:user-1',
      limit: 2,
      windowMs: 60_000,
      nowMs: baseMs + 61_000
    });
    expect(afterExpiry.allowed).toBe(true);
  });

  it('falls back cleanly to in-memory sliding window and recovers after expiry', () => {
    const key = `ts:rl:ai:fallback:${Date.now()}`;
    const baseMs = 1_700_000_000_000;

    const r1 = consumeInMemorySlidingWindow({ key, limit: 2, windowMs: 60_000, nowMs: baseMs });
    const r2 = consumeInMemorySlidingWindow({ key, limit: 2, windowMs: 60_000, nowMs: baseMs + 1000 });
    const r3 = consumeInMemorySlidingWindow({ key, limit: 2, windowMs: 60_000, nowMs: baseMs + 2000 });

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
    expect(r3.remaining).toBe(0);

    const recovered = consumeInMemorySlidingWindow({
      key,
      limit: 2,
      windowMs: 60_000,
      nowMs: baseMs + 61_000
    });
    expect(recovered.allowed).toBe(true);
    expect(recovered.used).toBe(1);
  });
});

describe('Monthly AI quota metering', () => {
  it('enforces 20-message free cap and unlocks unlimited quizzes for AI Pro', () => {
    const freeExceeded = evaluateMonthlyQuota({
      planTier: 'FREE',
      used: 20,
      freeLimit: 20,
      proLimit: 500,
      resetsAtIso: '2027-01-01T00:00:00.000Z'
    });
    expect(freeExceeded.allowed).toBe(false);
    expect(freeExceeded.remaining).toBe(0);

    const proQuiz = evaluateMonthlyQuota({
      planTier: 'PRO',
      used: 600,
      freeLimit: 20,
      proLimit: 500,
      maxLimit: 2500,
      unlimitedForPro: true,
      resetsAtIso: '2027-01-01T00:00:00.000Z'
    });
    expect(proQuiz.allowed).toBe(true);

    const maxChat = evaluateMonthlyQuota({
      planTier: 'MAX',
      used: 2499,
      freeLimit: 20,
      proLimit: 500,
      maxLimit: 2500,
      resetsAtIso: '2027-01-01T00:00:00.000Z'
    });
    expect(maxChat.allowed).toBe(true);
    expect(maxChat.remaining).toBe(1);
  });

  it('atomically reserves and refunds monthly quota slots without concurrency overshoot', async () => {
    const counters = new Map<string, number>();
    const client: RedisEvalLike = {
      async eval(script, _numKeys, ...args) {
        const key = String(args[0]);
        if (script.includes('DECR')) {
          const current = counters.get(key) ?? 0;
          if (current <= 0) {
            return 0;
          }
          const next = Math.max(0, current - 1);
          counters.set(key, next);
          return next;
        }
        const limit = Number(args[1]);
        const seed = Number(args[3]);
        const current = counters.has(key) ? (counters.get(key) ?? 0) : seed;
        if (!counters.has(key)) {
          counters.set(key, current);
        }
        if (current >= limit) {
          return [0, current];
        }
        const next = current + 1;
        counters.set(key, next);
        return [1, next];
      }
    };

    const burst = await Promise.all(
      Array.from({ length: 10 }, () =>
        consumeMonthlyQuotaSlot({
          client,
          key: 'ts:quota:user-burst:2026-12',
          limit: 3,
          ttlSeconds: 3600,
          seed: 0
        })
      )
    );

    const allowedCount = burst.filter((item) => item.allowed).length;
    const deniedCount = burst.filter((item) => !item.allowed).length;
    expect(allowedCount).toBe(3);
    expect(deniedCount).toBe(7);

    const afterRefund = await releaseMonthlyQuotaSlot({
      client,
      key: 'ts:quota:user-burst:2026-12'
    });
    expect(afterRefund).toBe(2);

    const retry = await consumeMonthlyQuotaSlot({
      client,
      key: 'ts:quota:user-burst:2026-12',
      limit: 3,
      ttlSeconds: 3600,
      seed: 0
    });
    expect(retry.allowed).toBe(true);
    expect(retry.used).toBe(3);
    expect(retry.remaining).toBe(0);
  });
});

describe('Unified fixed-window rate limiter and IP extraction', () => {
  it('extracts client IP from X-Real-IP or right-most X-Forwarded-For hop and enforces window limit', async () => {
    const withRealIp = new Headers({
      'x-forwarded-for': '203.0.113.42, 10.0.0.1',
      'x-real-ip': '10.0.0.2'
    });
    expect(extractClientIp(withRealIp)).toBe('10.0.0.2');

    const withXffOnly = new Headers({
      'x-forwarded-for': '203.0.113.42, 198.51.100.77'
    });
    expect(extractClientIp(withXffOnly)).toBe('198.51.100.77');
    expect(extractClientIp(new Headers())).toBe('local');

    const bucketKey = `ts:test:fixed:${Date.now()}`;
    await enforceFixedWindowRateLimit({
      key: bucketKey,
      limit: 2,
      windowSeconds: 60,
      message: 'Rate limit exceeded'
    });
    await enforceFixedWindowRateLimit({
      key: bucketKey,
      limit: 2,
      windowSeconds: 60,
      message: 'Rate limit exceeded'
    });

    await expect(
      enforceFixedWindowRateLimit({
        key: bucketKey,
        limit: 2,
        windowSeconds: 60,
        message: 'Rate limit exceeded'
      })
    ).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      statusCode: 429
    } satisfies Partial<AppError>);
  });
});