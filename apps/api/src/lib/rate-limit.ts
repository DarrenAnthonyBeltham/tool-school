import { randomUUID } from 'node:crypto';
import { aiUsageLogs, users } from '@tool-school/db';
import { AppError, PLAN_DEFAULTS, type PlanTier } from '@tool-school/shared';
import { and, eq, gte, sql } from 'drizzle-orm';
import { env } from '../env';
import { db } from './db';
import { getApiPlanDefinition } from './plans';
import {
  getCurrentYearMonth,
  getMonthlyQuizQuotaCacheKey,
  getMonthlyQuotaCacheKey,
  redis
} from './redis';

const RESERVE_MONTHLY_QUOTA_LUA = `
local key = KEYS[1]
local limit = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2])
local seed = tonumber(ARGV[3])

local current = redis.call('GET', key)
if current == false then
  current = seed
  redis.call('SET', key, current, 'EX', ttl)
else
  current = tonumber(current) or 0
end

if current >= limit then
  return {0, current}
end

local nextVal = redis.call('INCR', key)
if redis.call('TTL', key) < 0 then
  redis.call('EXPIRE', key, ttl)
end
return {1, nextVal}
`;

const REFUND_MONTHLY_QUOTA_LUA = `
local key = KEYS[1]
local current = tonumber(redis.call('GET', key))
if not current or current <= 0 then
  return 0
end

local nextVal = redis.call('DECR', key)
if nextVal < 0 then
  redis.call('SET', key, 0, 'KEEPTTL')
  return 0
end
return nextVal
`;

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local nowMs = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local maxRequests = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, '-inf', nowMs - windowMs)
local currentCount = redis.call('ZCARD', key)

if currentCount >= maxRequests then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local oldestScore = tonumber(oldest[2]) or nowMs
  return {0, currentCount, oldestScore + windowMs}
end

redis.call('ZADD', key, nowMs, member)
redis.call('PEXPIRE', key, windowMs)
return {1, currentCount + 1, nowMs + windowMs}
`;

export interface SlidingWindowResult {
  allowed: boolean;
  limit: number;
  used: number;
  remaining: number;
  resetAtIso: string;
}

export interface RedisEvalLike {
  eval(
    script: string,
    numKeys: number,
    ...args: Array<string | number>
  ): Promise<unknown>;
}

export async function consumeSlidingWindowRateLimit(params: {
  client: RedisEvalLike;
  key: string;
  limit: number;
  windowMs: number;
  nowMs?: number;
}): Promise<SlidingWindowResult> {
  const nowMs = params.nowMs ?? Date.now();
  const member = `${nowMs}-${randomUUID()}`;

  const rawResult = await params.client.eval(
    SLIDING_WINDOW_LUA,
    1,
    params.key,
    nowMs,
    params.windowMs,
    params.limit,
    member
  );

  const tuple = Array.isArray(rawResult) ? rawResult : [1, 1, nowMs + params.windowMs];
  const allowed = Number(tuple[0]) === 1;
  const used = Number(tuple[1]) || 0;
  const resetMs = Number(tuple[2]) || nowMs + params.windowMs;

  return {
    allowed,
    limit: params.limit,
    used,
    remaining: Math.max(0, params.limit - used),
    resetAtIso: new Date(resetMs).toISOString()
  };
}

const fallbackSlidingWindows = new Map<string, number[]>();

function pruneExpiredFallbackSlidingWindows(nowMs: number, windowMs: number): void {
  if (fallbackSlidingWindows.size < MAX_FALLBACK_RATE_BUCKETS) {
    return;
  }
  const cutoff = nowMs - windowMs;
  for (const [bucketKey, timestamps] of fallbackSlidingWindows) {
    const active = timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      fallbackSlidingWindows.delete(bucketKey);
    } else if (active.length !== timestamps.length) {
      fallbackSlidingWindows.set(bucketKey, active);
    }
  }
  if (fallbackSlidingWindows.size >= MAX_FALLBACK_RATE_BUCKETS) {
    const oldestKey = fallbackSlidingWindows.keys().next().value;
    if (oldestKey) {
      fallbackSlidingWindows.delete(oldestKey);
    }
  }
}

export function consumeInMemorySlidingWindow(params: {
  key: string;
  limit: number;
  windowMs: number;
  nowMs?: number;
}): SlidingWindowResult {
  const nowMs = params.nowMs ?? Date.now();
  const cutoff = nowMs - params.windowMs;
  const active = (fallbackSlidingWindows.get(params.key) ?? []).filter(
    (ts) => ts > cutoff
  );

  if (active.length >= params.limit) {
    fallbackSlidingWindows.set(params.key, active);
    const oldestTs = active[0] ?? nowMs;
    return {
      allowed: false,
      limit: params.limit,
      used: active.length,
      remaining: 0,
      resetAtIso: new Date(oldestTs + params.windowMs).toISOString()
    };
  }

  pruneExpiredFallbackSlidingWindows(nowMs, params.windowMs);
  active.push(nowMs);
  fallbackSlidingWindows.set(params.key, active);

  return {
    allowed: true,
    limit: params.limit,
    used: active.length,
    remaining: Math.max(0, params.limit - active.length),
    resetAtIso: new Date(nowMs + params.windowMs).toISOString()
  };
}

export async function checkAiRateLimit(
  userId: string,
  planTier: PlanTier = 'FREE'
): Promise<SlidingWindowResult> {
  const planLimit = getApiPlanDefinition(planTier).entitlements.rateLimitPerMinute;
  const limit = planLimit > 0 ? planLimit : env.AI_RATE_LIMIT_PER_MINUTE;
  const key = `ts:rl:ai:${userId}`;
  const windowMs = 60_000;

  try {
    return await consumeSlidingWindowRateLimit({
      client: redis,
      key,
      limit,
      windowMs
    });
  } catch {
    return consumeInMemorySlidingWindow({
      key,
      limit,
      windowMs
    });
  }
}

export interface MonthlyQuotaResult {
  allowed: boolean;
  planTier: PlanTier;
  used: number;
  limit: number;
  remaining: number;
  resetsAtIso: string;
}

export interface MonthlyQuizQuotaResult {
  allowed: boolean;
  planTier: PlanTier;
  used: number;
  limit: number | null;
  remaining: number | null;
  resetsAtIso: string;
}

function getMonthBoundariesUtc(now = new Date()): {
  start: Date;
  nextReset: Date;
  ttlSeconds: number;
} {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  const nextReset = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0)
  );
  const ttlSeconds = Math.max(
    60,
    Math.ceil((nextReset.getTime() - now.getTime()) / 1000)
  );
  return { start, nextReset, ttlSeconds };
}

export function evaluateMonthlyQuota(params: {
  planTier: PlanTier;
  used: number;
  freeLimit: number;
  proLimit: number;
  maxLimit?: number;
  unlimitedForPro?: boolean;
  resetsAtIso: string;
}): MonthlyQuotaResult {
  const limit =
    params.planTier === 'MAX'
      ? (params.maxLimit ?? PLAN_DEFAULTS.maxMonthlyMessageLimit)
      : params.planTier === 'PRO'
        ? params.proLimit
        : params.freeLimit;

  if ((params.planTier === 'PRO' || params.planTier === 'MAX') && params.unlimitedForPro) {
    return {
      allowed: true,
      planTier: params.planTier,
      used: params.used,
      limit,
      remaining: limit,
      resetsAtIso: params.resetsAtIso
    };
  }

  return {
    allowed: params.used < limit,
    planTier: params.planTier,
    used: params.used,
    limit,
    remaining: Math.max(0, limit - params.used),
    resetsAtIso: params.resetsAtIso
  };
}

export async function getFreshUserPlanTier(userId: string): Promise<PlanTier> {
  const userRows = await db
    .select({ planTier: users.planTier })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return userRows[0]?.planTier ?? 'FREE';
}

export async function checkMonthlyAiQuota(params: {
  userId: string;
  planTier?: PlanTier;
  unlimitedForPro?: boolean;
}): Promise<MonthlyQuotaResult> {
  const now = new Date();
  const { start, nextReset, ttlSeconds } = getMonthBoundariesUtc(now);
  const yearMonth = getCurrentYearMonth(now);
  const quotaKey = getMonthlyQuotaCacheKey(params.userId, yearMonth);

  const planTier = params.planTier ?? (await getFreshUserPlanTier(params.userId));

  let usedCount: number | null = null;
  try {
    const cached = await redis.get(quotaKey);
    if (cached !== null) {
      const parsed = Number(cached);
      if (Number.isInteger(parsed) && parsed >= 0) {
        usedCount = parsed;
      }
    }
  } catch {
    usedCount = null;
  }

  if (usedCount === null) {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(aiUsageLogs)
      .where(
        and(
          eq(aiUsageLogs.userId, params.userId),
          eq(aiUsageLogs.actionType, 'TUTOR_CHAT'),
          gte(aiUsageLogs.createdAt, start)
        )
      );

    usedCount = rows[0]?.count ?? 0;

    try {
      await redis.set(quotaKey, String(usedCount), 'EX', ttlSeconds);
    } catch {
      return evaluateMonthlyQuota({
        planTier,
        used: usedCount,
        freeLimit: env.AI_FREE_MONTHLY_MESSAGE_LIMIT,
        proLimit: env.AI_PRO_MONTHLY_MESSAGE_LIMIT,
        maxLimit: env.AI_MAX_MONTHLY_MESSAGE_LIMIT,
        unlimitedForPro: params.unlimitedForPro,
        resetsAtIso: nextReset.toISOString()
      });
    }
  }

  return evaluateMonthlyQuota({
    planTier,
    used: usedCount,
    freeLimit: env.AI_FREE_MONTHLY_MESSAGE_LIMIT,
    proLimit: env.AI_PRO_MONTHLY_MESSAGE_LIMIT,
    maxLimit: env.AI_MAX_MONTHLY_MESSAGE_LIMIT,
    unlimitedForPro: params.unlimitedForPro,
    resetsAtIso: nextReset.toISOString()
  });
}

export async function checkMonthlyQuizQuota(params: {
  userId: string;
  planTier?: PlanTier;
}): Promise<MonthlyQuizQuotaResult> {
  const now = new Date();
  const { start, nextReset } = getMonthBoundariesUtc(now);
  const planTier = params.planTier ?? (await getFreshUserPlanTier(params.userId));
  const plan = getApiPlanDefinition(planTier);

  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(aiUsageLogs)
    .where(
      and(
        eq(aiUsageLogs.userId, params.userId),
        eq(aiUsageLogs.actionType, 'AUTO_QUIZ'),
        gte(aiUsageLogs.createdAt, start)
      )
    );

  const used = rows[0]?.count ?? 0;
  const limit = plan.entitlements.monthlyQuizLimit;

  if (limit === null) {
    return {
      allowed: true,
      planTier,
      used,
      limit: null,
      remaining: null,
      resetsAtIso: nextReset.toISOString()
    };
  }

  return {
    allowed: used < limit,
    planTier,
    used,
    limit,
    remaining: Math.max(0, limit - used),
    resetsAtIso: nextReset.toISOString()
  };
}

export interface MonthlyQuotaReservation {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
}

export async function consumeMonthlyQuotaSlot(params: {
  client: RedisEvalLike;
  key: string;
  limit: number;
  ttlSeconds: number;
  seed: number;
}): Promise<MonthlyQuotaReservation> {
  const rawResult = await params.client.eval(
    RESERVE_MONTHLY_QUOTA_LUA,
    1,
    params.key,
    params.limit,
    params.ttlSeconds,
    params.seed
  );

  const tuple = Array.isArray(rawResult) ? rawResult : [0, params.limit];
  const allowed = Number(tuple[0]) === 1;
  const used = Number(tuple[1]) || 0;

  return {
    allowed,
    used,
    limit: params.limit,
    remaining: Math.max(0, params.limit - used)
  };
}

export async function releaseMonthlyQuotaSlot(params: {
  client: RedisEvalLike;
  key: string;
}): Promise<number> {
  const rawResult = await params.client.eval(REFUND_MONTHLY_QUOTA_LUA, 1, params.key);
  return Math.max(0, Number(rawResult) || 0);
}

export async function reserveMonthlyAiQuota(params: {
  userId: string;
  planTier?: PlanTier;
}): Promise<MonthlyQuotaResult> {
  const now = new Date();
  const { start, nextReset, ttlSeconds } = getMonthBoundariesUtc(now);
  const yearMonth = getCurrentYearMonth(now);
  const quotaKey = getMonthlyQuotaCacheKey(params.userId, yearMonth);
  const planTier = params.planTier ?? (await getFreshUserPlanTier(params.userId));
  const limit =
    planTier === 'MAX'
      ? env.AI_MAX_MONTHLY_MESSAGE_LIMIT
      : planTier === 'PRO'
        ? env.AI_PRO_MONTHLY_MESSAGE_LIMIT
        : env.AI_FREE_MONTHLY_MESSAGE_LIMIT;

  let seed = 0;
  let keyExists = false;
  try {
    keyExists = (await redis.exists(quotaKey)) === 1;
  } catch {
    keyExists = false;
  }

  if (!keyExists) {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(aiUsageLogs)
      .where(
        and(
          eq(aiUsageLogs.userId, params.userId),
          eq(aiUsageLogs.actionType, 'TUTOR_CHAT'),
          gte(aiUsageLogs.createdAt, start)
        )
      );
    seed = rows[0]?.count ?? 0;
  }

  try {
    const reserved = await consumeMonthlyQuotaSlot({
      client: redis,
      key: quotaKey,
      limit,
      ttlSeconds,
      seed
    });
    return {
      allowed: reserved.allowed,
      planTier,
      used: reserved.used,
      limit: reserved.limit,
      remaining: reserved.remaining,
      resetsAtIso: nextReset.toISOString()
    };
  } catch {
    const evaluated = evaluateMonthlyQuota({
      planTier,
      used: seed,
      freeLimit: env.AI_FREE_MONTHLY_MESSAGE_LIMIT,
      proLimit: env.AI_PRO_MONTHLY_MESSAGE_LIMIT,
      maxLimit: env.AI_MAX_MONTHLY_MESSAGE_LIMIT,
      unlimitedForPro: false,
      resetsAtIso: nextReset.toISOString()
    });
    return evaluated.allowed
      ? {
          ...evaluated,
          used: evaluated.used + 1,
          remaining: Math.max(0, evaluated.remaining - 1)
        }
      : evaluated;
  }
}

export async function refundMonthlyAiQuota(userId: string): Promise<void> {
  const quotaKey = getMonthlyQuotaCacheKey(userId, getCurrentYearMonth());
  try {
    await releaseMonthlyQuotaSlot({ client: redis, key: quotaKey });
  } catch {
    return;
  }
}

export async function reserveMonthlyQuizQuota(params: {
  userId: string;
  planTier?: PlanTier;
}): Promise<MonthlyQuizQuotaResult> {
  const now = new Date();
  const { start, nextReset, ttlSeconds } = getMonthBoundariesUtc(now);
  const planTier = params.planTier ?? (await getFreshUserPlanTier(params.userId));
  const plan = getApiPlanDefinition(planTier);
  const limit = plan.entitlements.monthlyQuizLimit;

  if (limit === null) {
    return {
      allowed: true,
      planTier,
      used: 0,
      limit: null,
      remaining: null,
      resetsAtIso: nextReset.toISOString()
    };
  }

  const yearMonth = getCurrentYearMonth(now);
  const quotaKey = getMonthlyQuizQuotaCacheKey(params.userId, yearMonth);

  let seed = 0;
  let keyExists = false;
  try {
    keyExists = (await redis.exists(quotaKey)) === 1;
  } catch {
    keyExists = false;
  }

  if (!keyExists) {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(aiUsageLogs)
      .where(
        and(
          eq(aiUsageLogs.userId, params.userId),
          eq(aiUsageLogs.actionType, 'AUTO_QUIZ'),
          gte(aiUsageLogs.createdAt, start)
        )
      );
    seed = rows[0]?.count ?? 0;
  }

  try {
    const reserved = await consumeMonthlyQuotaSlot({
      client: redis,
      key: quotaKey,
      limit,
      ttlSeconds,
      seed
    });
    return {
      allowed: reserved.allowed,
      planTier,
      used: reserved.used,
      limit: reserved.limit,
      remaining: reserved.remaining,
      resetsAtIso: nextReset.toISOString()
    };
  } catch {
    return {
      allowed: seed < limit,
      planTier,
      used: seed < limit ? seed + 1 : seed,
      limit,
      remaining: Math.max(0, limit - (seed < limit ? seed + 1 : seed)),
      resetsAtIso: nextReset.toISOString()
    };
  }
}

export async function refundMonthlyQuizQuota(userId: string): Promise<void> {
  const quotaKey = getMonthlyQuizQuotaCacheKey(userId, getCurrentYearMonth());
  try {
    await releaseMonthlyQuotaSlot({ client: redis, key: quotaKey });
  } catch {
    return;
  }
}

export async function incrementMonthlyAiQuota(userId: string): Promise<void> {
  const now = new Date();
  const { ttlSeconds } = getMonthBoundariesUtc(now);
  const yearMonth = getCurrentYearMonth(now);
  const quotaKey = getMonthlyQuotaCacheKey(userId, yearMonth);

  try {
    const nextValue = await redis.incr(quotaKey);
    if (nextValue === 1) {
      await redis.expire(quotaKey, ttlSeconds);
    }
  } catch {
    return;
  }
}

const FIXED_WINDOW_COUNTER_LUA = `
local key = KEYS[1]
local windowSeconds = tonumber(ARGV[1])
local nextVal = redis.call('INCR', key)
local ttl = redis.call('TTL', key)
if nextVal == 1 or ttl < 0 then
  redis.call('EXPIRE', key, windowSeconds)
  ttl = windowSeconds
end
return {nextVal, ttl}
`;

const MAX_FALLBACK_RATE_BUCKETS = 5000;
const fallbackFixedWindowBuckets = new Map<string, { count: number; resetAt: number }>();

function pruneExpiredFallbackBuckets(nowMs: number): void {
  if (fallbackFixedWindowBuckets.size < MAX_FALLBACK_RATE_BUCKETS) {
    return;
  }
  for (const [bucketKey, entry] of fallbackFixedWindowBuckets) {
    if (entry.resetAt <= nowMs) {
      fallbackFixedWindowBuckets.delete(bucketKey);
    }
  }
  if (fallbackFixedWindowBuckets.size >= MAX_FALLBACK_RATE_BUCKETS) {
    const oldestKey = fallbackFixedWindowBuckets.keys().next().value;
    if (oldestKey) {
      fallbackFixedWindowBuckets.delete(oldestKey);
    }
  }
}

export function extractClientIp(headers: Headers): string {
  if (env.TRUST_CLOUDFLARE_IP_HEADER) {
    const cfIp = headers.get('cf-connecting-ip')?.trim();
    if (cfIp) {
      return cfIp;
    }
  }
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) {
    return realIp;
  }
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const hops = forwarded
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const rightmost = hops[hops.length - 1];
    if (rightmost) {
      return rightmost;
    }
  }
  return 'local';
}

export interface FixedWindowRateLimitStatus {
  limit: number;
  used: number;
  remaining: number;
  resetSeconds: number;
}

export async function enforceFixedWindowRateLimit(params: {
  key: string;
  limit: number;
  windowSeconds: number;
  message: string;
}): Promise<FixedWindowRateLimitStatus> {
  try {
    const rawResult = await redis.eval(
      FIXED_WINDOW_COUNTER_LUA,
      1,
      params.key,
      params.windowSeconds
    );
    const tuple = Array.isArray(rawResult)
      ? rawResult
      : [rawResult, params.windowSeconds];
    const count = Number(tuple[0]) || 0;
    const ttlSeconds = Math.max(1, Number(tuple[1]) || params.windowSeconds);
    if (count > params.limit) {
      throw new AppError('RATE_LIMITED', 429, params.message, {
        retryAfterSec: ttlSeconds
      });
    }
    return {
      limit: params.limit,
      used: count,
      remaining: Math.max(0, params.limit - count),
      resetSeconds: ttlSeconds
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
  }

  const nowMs = Date.now();
  const existing = fallbackFixedWindowBuckets.get(params.key);
  if (!existing || existing.resetAt <= nowMs) {
    pruneExpiredFallbackBuckets(nowMs);
    fallbackFixedWindowBuckets.set(params.key, {
      count: 1,
      resetAt: nowMs + params.windowSeconds * 1000
    });
    return {
      limit: params.limit,
      used: 1,
      remaining: Math.max(0, params.limit - 1),
      resetSeconds: params.windowSeconds
    };
  }

  existing.count += 1;
  const resetSeconds = Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000));
  if (existing.count > params.limit) {
    throw new AppError('RATE_LIMITED', 429, params.message, {
      retryAfterSec: resetSeconds
    });
  }
  return {
    limit: params.limit,
    used: existing.count,
    remaining: Math.max(0, params.limit - existing.count),
    resetSeconds
  };
}
