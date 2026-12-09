import { randomUUID } from 'node:crypto';
import { aiUsageLogs, users } from '@tool-school/db';
import { PLAN_DEFAULTS, type PlanTier } from '@tool-school/shared';
import { and, eq, gte, sql } from 'drizzle-orm';
import { env } from '../env';
import { db } from './db';
import { getApiPlanDefinition } from './plans';
import {
  getCurrentYearMonth,
  getMonthlyQuotaCacheKey,
  redis
} from './redis';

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

export async function checkAiRateLimit(
  userId: string,
  planTier: PlanTier = 'FREE'
): Promise<SlidingWindowResult> {
  const planLimit = getApiPlanDefinition(planTier).entitlements.rateLimitPerMinute;
  const limit = planLimit > 0 ? planLimit : env.AI_RATE_LIMIT_PER_MINUTE;
  return consumeSlidingWindowRateLimit({
    client: redis,
    key: `ts:rl:ai:${userId}`,
    limit,
    windowMs: 60_000
  });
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
