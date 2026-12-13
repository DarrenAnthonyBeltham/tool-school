import Redis from 'ioredis';
import { env } from '../env';
import { rootLogger } from './logger';

const isTestEnv = env.NODE_ENV === 'test';

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: isTestEnv ? 0 : 3,
  enableReadyCheck: !isTestEnv,
  enableOfflineQueue: !isTestEnv,
  lazyConnect: isTestEnv,
  ...(isTestEnv ? { retryStrategy: () => null } : {})
});

redis.on('error', (error) => {
  if (!isTestEnv) {
    rootLogger.error({ err: error }, 'redis_connection_error');
  }
});

export function getEnrollmentCacheKey(userId: string, courseId: string): string {
  return `ts:enrollment:${userId}:${courseId}`;
}

export function getMonthlyQuotaCacheKey(userId: string, yearMonth: string): string {
  return `ts:quota:${userId}:${yearMonth}`;
}

export function getMonthlyQuizQuotaCacheKey(userId: string, yearMonth: string): string {
  return `ts:quota:quiz:${userId}:${yearMonth}`;
}

export function getUserPlanCacheKey(userId: string): string {
  return `ts:plan:${userId}`;
}

export function getCurrentYearMonth(now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export async function invalidateUserBillingCaches(
  userId: string,
  courseId?: string | null
): Promise<void> {
  const keys = [
    getUserPlanCacheKey(userId),
    getMonthlyQuotaCacheKey(userId, getCurrentYearMonth()),
    getMonthlyQuizQuotaCacheKey(userId, getCurrentYearMonth())
  ];

  if (courseId) {
    keys.push(getEnrollmentCacheKey(userId, courseId));
  }

  try {
    await redis.del(...keys);
  } catch (error) {
    rootLogger.warn({ err: error, userId, courseId }, 'redis_cache_invalidation_failed');
  }
}