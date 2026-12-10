import { analyticsEvents, courses } from '@tool-school/db';
import { AppError, trackAnalyticsEventSchema } from '@tool-school/shared';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../lib/db';
import { redis } from '../lib/redis';
import { parseJsonBody } from '../lib/validation';
import type { AppBindings } from '../types';

export const analyticsRoutes = new Hono<AppBindings>();

const ANALYTICS_EVENTS_LIMIT_PER_MIN = 120;
const fallbackAnalyticsBuckets = new Map<string, { count: number; resetAt: number }>();

function extractClientKey(headers: Headers, userId: string | undefined): string {
  if (userId) {
    return `user:${userId}`;
  }
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    return `ip:${forwarded.split(',')[0]?.trim() || 'unknown'}`;
  }
  return `ip:${headers.get('x-real-ip')?.trim() || 'local'}`;
}

async function enforceAnalyticsRateLimit(clientKey: string): Promise<void> {
  const key = `ts:analytics:rl:${clientKey}`;
  try {
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, 60);
    }
    if (count > ANALYTICS_EVENTS_LIMIT_PER_MIN) {
      throw new AppError(
        'RATE_LIMITED',
        429,
        'Too many analytics events submitted. Please retry in a minute.'
      );
    }
    return;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
  }

  const now = Date.now();
  const entry = fallbackAnalyticsBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    fallbackAnalyticsBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return;
  }
  entry.count += 1;
  if (entry.count > ANALYTICS_EVENTS_LIMIT_PER_MIN) {
    throw new AppError(
      'RATE_LIMITED',
      429,
      'Too many analytics events submitted. Please retry in a minute.'
    );
  }
}

analyticsRoutes.post('/events', async (c) => {
  const viewer = c.get('user');
  await enforceAnalyticsRateLimit(extractClientKey(c.req.raw.headers, viewer?.id));
  const body = await parseJsonBody(c, trackAnalyticsEventSchema);

  let resolvedCourseId: string | null = null;
  if (body.courseId) {
    const courseRows = await db
      .select({ id: courses.id })
      .from(courses)
      .where(eq(courses.id, body.courseId))
      .limit(1);
    resolvedCourseId = courseRows[0]?.id ?? null;
  }

  const inserted = await db
    .insert(analyticsEvents)
    .values({
      userId: viewer?.id ?? null,
      sessionKey: body.sessionKey ?? null,
      eventName: body.eventName,
      courseId: resolvedCourseId,
      courseSlug: body.courseSlug ?? null,
      metadataJson: body.metadata ?? null
    })
    .returning({ id: analyticsEvents.id });

  return c.json({ recorded: true, id: inserted[0]?.id ?? null }, 201);
});
