import { analyticsEvents, courses } from '@tool-school/db';
import { trackAnalyticsEventSchema } from '@tool-school/shared';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../lib/db';
import { enforceFixedWindowRateLimit, extractClientIp } from '../lib/rate-limit';
import { parseJsonBody } from '../lib/validation';
import type { AppBindings } from '../types';

export const analyticsRoutes = new Hono<AppBindings>();

const ANALYTICS_EVENTS_LIMIT_PER_MIN = 120;

analyticsRoutes.post('/events', async (c) => {
  const viewer = c.get('user');
  const clientKey = viewer
    ? `user:${viewer.id}`
    : `ip:${extractClientIp(c.req.raw.headers)}`;
  await enforceFixedWindowRateLimit({
    key: `ts:analytics:rl:${clientKey}`,
    limit: ANALYTICS_EVENTS_LIMIT_PER_MIN,
    windowSeconds: 60,
    message: 'Too many analytics events submitted. Please retry in a minute.'
  });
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
