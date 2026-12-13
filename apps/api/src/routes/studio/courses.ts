import { chapters, courseLabs, courses, enrollments } from '@tool-school/db';
import { AppError, createCourseSchema, updateCourseSchema } from '@tool-school/shared';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../../lib/db';
import { triggerWebRevalidation } from '../../lib/revalidate';
import { parseJsonBody } from '../../lib/validation';
import { getAuthenticatedUser } from '../../middleware/auth';
import type { AppBindings } from '../../types';
import { loadOwnedCourse } from './helpers';

export const studioCourseRoutes = new Hono<AppBindings>({ strict: false });

studioCourseRoutes.get('/courses', async (c) => {
  const user = getAuthenticatedUser(c);

  const chapterAgg = db
    .select({
      courseId: chapters.courseId,
      chapterCount: sql<number>`count(*)::int`.as('chapter_count')
    })
    .from(chapters)
    .groupBy(chapters.courseId)
    .as('ch_agg');

  const labAgg = db
    .select({
      courseId: courseLabs.courseId,
      labCount: sql<number>`count(*)::int`.as('lab_count')
    })
    .from(courseLabs)
    .groupBy(courseLabs.courseId)
    .as('lab_agg');

  const enrollAgg = db
    .select({
      courseId: enrollments.courseId,
      activeEnrollments:
        sql<number>`count(*) filter (where ${enrollments.status} = 'ACTIVE')::int`.as(
          'active_enrollments'
        )
    })
    .from(enrollments)
    .groupBy(enrollments.courseId)
    .as('enroll_agg');

  const items = await db
    .select({
      id: courses.id,
      creatorId: courses.creatorId,
      slug: courses.slug,
      title: courses.title,
      summary: courses.summary,
      category: courses.category,
      level: courses.level,
      priceIdr: courses.priceIdr,
      coverKey: courses.coverKey,
      status: courses.status,
      createdAt: courses.createdAt,
      updatedAt: courses.updatedAt,
      chapterCount: sql<number>`coalesce(${chapterAgg.chapterCount}, 0)::int`,
      labCount: sql<number>`coalesce(${labAgg.labCount}, 0)::int`,
      activeEnrollments: sql<number>`coalesce(${enrollAgg.activeEnrollments}, 0)::int`
    })
    .from(courses)
    .leftJoin(chapterAgg, eq(chapterAgg.courseId, courses.id))
    .leftJoin(labAgg, eq(labAgg.courseId, courses.id))
    .leftJoin(enrollAgg, eq(enrollAgg.courseId, courses.id))
    .where(user.role === 'ADMIN' ? undefined : eq(courses.creatorId, user.id))
    .orderBy(desc(courses.updatedAt));

  return c.json({ items });
});

studioCourseRoutes.post('/courses', async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, createCourseSchema);

  const inserted = await db
    .insert(courses)
    .values({
      creatorId: user.id,
      title: body.title,
      slug: body.slug,
      summary: body.summary,
      category: body.category,
      level: body.level,
      priceIdr: body.priceIdr,
      coverKey: body.coverKey ?? null,
      status: 'DRAFT'
    })
    .returning();

  const created = inserted[0];
  if (!created) {
    throw new AppError('INTERNAL_ERROR', 500, 'Failed to create course');
  }

  return c.json({ course: created }, 201);
});

studioCourseRoutes.get('/courses/:courseRef', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);

  const courseChapters = await db
    .select()
    .from(chapters)
    .where(eq(chapters.courseId, course.id))
    .orderBy(asc(chapters.position));

  return c.json({ course, chapters: courseChapters });
});

studioCourseRoutes.patch('/courses/:courseRef', async (c) => {
  const user = getAuthenticatedUser(c);
  const previousCourse = await loadOwnedCourse(c.req.param('courseRef'), user);

  const body = await parseJsonBody(c, updateCourseSchema);

  const updatedRows = await db
    .update(courses)
    .set({
      ...body,
      updatedAt: new Date()
    })
    .where(eq(courses.id, previousCourse.id))
    .returning();

  const updated = updatedRows[0];
  if (!updated) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  void triggerWebRevalidation([
    'courses',
    `course:${previousCourse.slug}`,
    `course:${updated.slug}`
  ]);

  return c.json({ course: updated });
});

studioCourseRoutes.delete('/courses/:courseRef', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);

  const archivedRows = await db
    .update(courses)
    .set({
      status: 'ARCHIVED',
      updatedAt: new Date()
    })
    .where(eq(courses.id, course.id))
    .returning();

  void triggerWebRevalidation(['courses', `course:${course.slug}`]);

  return c.json({ course: archivedRows[0] });
});
