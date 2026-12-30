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

export function getCourseRagVersionKey(courseId: string): string {
  return `ts:cache:rag:ver:${courseId}`;
}

export async function getCourseRagCacheVersion(courseId: string): Promise<string> {
  try {
    const value = await redis.get(getCourseRagVersionKey(courseId));
    return value && value.length > 0 ? value : '0';
  } catch (error) {
    rootLogger.warn({ err: error, courseId }, 'rag_cache_version_read_failed');
    return '0';
  }
}

export async function bumpCourseRagCacheVersion(courseId: string): Promise<string | null> {
  try {
    const nextVersion = await redis.incr(getCourseRagVersionKey(courseId));
    return String(nextVersion);
  } catch (error) {
    rootLogger.warn({ err: error, courseId }, 'rag_cache_version_bump_failed');
    return null;
  }
}

export function getRagQueryCacheKey(
  courseId: string,
  chapterId: string | null,
  queryHash: string,
  version = '0'
): string {
  return `ts:cache:rag:${courseId}:v${version}:${chapterId ?? 'all'}:${queryHash}`;
}

export function getCatalogCacheKey(queryHash: string): string {
  return `ts:cache:catalog:${queryHash}`;
}

export async function invalidateCatalogCache(): Promise<void> {
  const pattern = 'ts:cache:catalog:*';
  let cursor = '0';

  try {
    do {
      const [nextCursor, keys] = await redis.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        100
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } while (cursor !== '0');
  } catch (error) {
    rootLogger.warn({ err: error }, 'catalog_cache_invalidation_failed');
  }
}

export async function invalidateCourseRagCache(courseId: string): Promise<void> {
  await bumpCourseRagCacheVersion(courseId);
}

export function getCurrentYearMonth(now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export const AI_CIRCUIT_BREAKER_KEY = 'ts:ai:circuit_breaker';

export async function isAiCircuitBreakerEnabled(): Promise<boolean> {
  try {
    const value = await redis.get(AI_CIRCUIT_BREAKER_KEY);
    return value === '1';
  } catch (error) {
    rootLogger.warn({ err: error }, 'ai_circuit_breaker_read_failed');
    return false;
  }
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