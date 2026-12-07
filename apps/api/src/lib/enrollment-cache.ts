import { enrollments } from '@tool-school/db';
import { and, eq } from 'drizzle-orm';
import { db } from './db';
import { rootLogger } from './logger';
import { getEnrollmentCacheKey, redis } from './redis';

const ENROLLMENT_CACHE_TTL_SECONDS = 300;

export async function hasActiveEnrollmentCached(
  userId: string,
  courseId: string
): Promise<boolean> {
  const cacheKey = getEnrollmentCacheKey(userId, courseId);

  try {
    const cached = await redis.get(cacheKey);
    if (cached === '1') {
      return true;
    }
    if (cached === '0') {
      return false;
    }
  } catch (error) {
    rootLogger.warn({ err: error, userId, courseId }, 'enrollment_cache_read_failed');
  }

  const rows = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.userId, userId),
        eq(enrollments.courseId, courseId),
        eq(enrollments.status, 'ACTIVE')
      )
    )
    .limit(1);

  const isEnrolled = Boolean(rows[0]);

  try {
    await redis.set(cacheKey, isEnrolled ? '1' : '0', 'EX', ENROLLMENT_CACHE_TTL_SECONDS);
  } catch (error) {
    rootLogger.warn({ err: error, userId, courseId }, 'enrollment_cache_write_failed');
  }

  return isEnrolled;
}