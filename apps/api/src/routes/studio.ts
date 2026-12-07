import {
  aiUsageLogs,
  chapters,
  courses,
  creatorPayoutLedger,
  enrollments
} from '@tool-school/db';
import {
  AppError,
  canManageCourse,
  createChapterSchema,
  createCourseSchema,
  createPdfUploadUrlSchema,
  reorderChaptersSchema,
  slugSchema,
  updateChapterSchema,
  updateCourseSchema,
  uuidParamSchema
} from '@tool-school/shared';
import { and, asc, desc, eq, inArray, max, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../lib/db';
import { enqueueChapterIndexJob } from '../lib/queue';
import { triggerWebRevalidation } from '../lib/revalidate';
import { createChapterPdfUploadUrl } from '../lib/s3';
import { parseJsonBody, parseUuidParam } from '../lib/validation';
import { getAuthenticatedUser, requireRole } from '../middleware/auth';
import type { AppBindings } from '../types';

export const studioRoutes = new Hono<AppBindings>({ strict: false });

studioRoutes.use('*', requireRole(['CREATOR', 'ADMIN']));

async function loadOwnedCourse(
  courseRef: string,
  user: ReturnType<typeof getAuthenticatedUser>
) {
  const isUuid = uuidParamSchema.safeParse(courseRef).success;
  const isSlug = !isUuid && slugSchema.safeParse(courseRef).success;

  if (!isUuid && !isSlug) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Course identifier must be a valid course slug or UUID'
    );
  }

  const rows = await db
    .select()
    .from(courses)
    .where(isUuid ? eq(courses.id, courseRef) : eq(courses.slug, courseRef))
    .limit(1);

  const course = rows[0];
  if (!course) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  if (!canManageCourse(user, course.creatorId)) {
    throw new AppError('FORBIDDEN', 403, 'You do not own this course');
  }

  return course;
}

studioRoutes.get('/analytics', async (c) => {
  const user = getAuthenticatedUser(c);
  const ownedCourses = await db
    .select({ id: courses.id, title: courses.title, slug: courses.slug })
    .from(courses)
    .where(user.role === 'ADMIN' ? undefined : eq(courses.creatorId, user.id));

  const courseIds = ownedCourses.map((item) => item.id);

  if (courseIds.length === 0) {
    return c.json({
      summary: {
        grossSalesIdr: 0,
        platformFeeIdr: 0,
        netEarningsIdr: 0,
        activeEnrollments: 0,
        publishedCourses: 0
      },
      topAskedChapters: []
    });
  }

  const [ledgerRows, enrollmentRows, publishedRows, topAskedChapters] = await Promise.all([
    db
      .select({
        grossSalesIdr: sql<number>`coalesce(sum(${creatorPayoutLedger.grossIdr}), 0)::int`,
        platformFeeIdr: sql<number>`coalesce(sum(${creatorPayoutLedger.platformFeeIdr}), 0)::int`,
        netEarningsIdr: sql<number>`coalesce(sum(${creatorPayoutLedger.netIdr}), 0)::int`
      })
      .from(creatorPayoutLedger)
      .where(user.role === 'ADMIN' ? undefined : eq(creatorPayoutLedger.creatorId, user.id)),
    db
      .select({
        activeEnrollments: sql<number>`count(*)::int`
      })
      .from(enrollments)
      .where(and(inArray(enrollments.courseId, courseIds), eq(enrollments.status, 'ACTIVE'))),
    db
      .select({
        publishedCourses: sql<number>`count(*)::int`
      })
      .from(courses)
      .where(and(inArray(courses.id, courseIds), eq(courses.status, 'PUBLISHED'))),
    db
      .select({
        chapterId: chapters.id,
        chapterTitle: chapters.title,
        courseTitle: courses.title,
        questionCount: sql<number>`count(${aiUsageLogs.id})::int`
      })
      .from(aiUsageLogs)
      .innerJoin(chapters, eq(aiUsageLogs.chapterId, chapters.id))
      .innerJoin(courses, eq(aiUsageLogs.courseId, courses.id))
      .where(inArray(aiUsageLogs.courseId, courseIds))
      .groupBy(chapters.id, chapters.title, courses.title)
      .orderBy(desc(sql`count(${aiUsageLogs.id})`))
      .limit(5)
  ]);

  return c.json({
    summary: {
      grossSalesIdr: ledgerRows[0]?.grossSalesIdr ?? 0,
      platformFeeIdr: ledgerRows[0]?.platformFeeIdr ?? 0,
      netEarningsIdr: ledgerRows[0]?.netEarningsIdr ?? 0,
      activeEnrollments: enrollmentRows[0]?.activeEnrollments ?? 0,
      publishedCourses: publishedRows[0]?.publishedCourses ?? 0
    },
    topAskedChapters
  });
});

studioRoutes.get('/courses', async (c) => {
  const user = getAuthenticatedUser(c);
  const items = await db
    .select()
    .from(courses)
    .where(user.role === 'ADMIN' ? undefined : eq(courses.creatorId, user.id))
    .orderBy(desc(courses.updatedAt));

  return c.json({ items });
});

studioRoutes.post('/courses', async (c) => {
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

studioRoutes.get('/courses/:courseRef', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);

  const courseChapters = await db
    .select()
    .from(chapters)
    .where(eq(chapters.courseId, course.id))
    .orderBy(asc(chapters.position));

  return c.json({ course, chapters: courseChapters });
});

studioRoutes.patch('/courses/:courseRef', async (c) => {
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

studioRoutes.delete('/courses/:courseRef', async (c) => {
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

studioRoutes.post('/courses/:courseRef/chapters', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);

  const body = await parseJsonBody(c, createChapterSchema);

  let nextPosition = body.position;
  if (nextPosition === undefined) {
    const maxRows = await db
      .select({ maxPosition: max(chapters.position) })
      .from(chapters)
      .where(eq(chapters.courseId, course.id));
    nextPosition = (maxRows[0]?.maxPosition ?? 0) + 1;
  }

  const inserted = await db
    .insert(chapters)
    .values({
      courseId: course.id,
      title: body.title,
      slug: body.slug,
      contentMd: body.contentMd,
      pdfKey: body.pdfKey ?? null,
      isFreePreview: body.isFreePreview,
      position: nextPosition,
      indexStatus: 'INDEXING',
      chunkCount: 0
    })
    .returning();

  const chapter = inserted[0];
  if (!chapter) {
    throw new AppError('INTERNAL_ERROR', 500, 'Failed to create chapter');
  }

  const jobId = await enqueueChapterIndexJob({
    courseId: course.id,
    chapterId: chapter.id,
    courseSlug: course.slug
  });

  return c.json({ chapter, jobId }, 202);
});

studioRoutes.patch('/courses/:courseRef/chapters/:chapterId', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);
  const chapterId = parseUuidParam(c.req.param('chapterId'), 'chapterId');

  const body = await parseJsonBody(c, updateChapterSchema);
  const requiresReindex =
    body.title !== undefined ||
    body.contentMd !== undefined ||
    body.pdfKey !== undefined;

  const updatedRows = await db
    .update(chapters)
    .set({
      ...body,
      indexStatus: requiresReindex ? 'INDEXING' : undefined,
      updatedAt: new Date()
    })
    .where(and(eq(chapters.id, chapterId), eq(chapters.courseId, course.id)))
    .returning();

  const chapter = updatedRows[0];
  if (!chapter) {
    throw new AppError('NOT_FOUND', 404, 'Chapter not found');
  }

  if (requiresReindex) {
    const jobId = await enqueueChapterIndexJob({
      courseId: course.id,
      chapterId: chapter.id,
      courseSlug: course.slug
    });
    return c.json({ chapter, jobId }, 202);
  }

  void triggerWebRevalidation(['courses', `course:${course.slug}`]);
  return c.json({ chapter }, 200);
});

studioRoutes.post('/courses/:courseRef/chapters/:chapterId/reindex', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);
  const chapterId = parseUuidParam(c.req.param('chapterId'), 'chapterId');

  const updatedRows = await db
    .update(chapters)
    .set({
      indexStatus: 'INDEXING',
      updatedAt: new Date()
    })
    .where(and(eq(chapters.id, chapterId), eq(chapters.courseId, course.id)))
    .returning();

  const chapter = updatedRows[0];
  if (!chapter) {
    throw new AppError('NOT_FOUND', 404, 'Chapter not found');
  }

  const jobId = await enqueueChapterIndexJob({
    courseId: course.id,
    chapterId: chapter.id,
    courseSlug: course.slug
  });

  return c.json({ chapter, jobId }, 202);
});

studioRoutes.post('/courses/:courseRef/chapters/:chapterId/upload-url', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);
  const chapterId = parseUuidParam(c.req.param('chapterId'), 'chapterId');

  const chapterRows = await db
    .select({ id: chapters.id })
    .from(chapters)
    .where(and(eq(chapters.id, chapterId), eq(chapters.courseId, course.id)))
    .limit(1);

  if (!chapterRows[0]) {
    throw new AppError('NOT_FOUND', 404, 'Chapter not found');
  }

  const body = await parseJsonBody(c, createPdfUploadUrlSchema);

  const presigned = await createChapterPdfUploadUrl({
    courseId: course.id,
    chapterId,
    fileName: body.fileName,
    contentType: body.contentType,
    fileSizeBytes: body.fileSizeBytes
  });

  return c.json(presigned, 200);
});

studioRoutes.put('/courses/:courseRef/chapters/reorder', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);

  const body = await parseJsonBody(c, reorderChaptersSchema);

  const existingChapters = await db
    .select({ id: chapters.id })
    .from(chapters)
    .where(eq(chapters.courseId, course.id));

  const existingIds = new Set(existingChapters.map((item) => item.id));
  const uniqueRequestedIds = new Set(body.chapterIds);

  if (
    uniqueRequestedIds.size !== existingIds.size ||
    body.chapterIds.length !== existingIds.size ||
    body.chapterIds.some((id) => !existingIds.has(id))
  ) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'chapterIds must contain every chapter ID belonging to this course exactly once'
    );
  }

  await db.transaction(async (tx) => {
    for (const [index, chapterId] of body.chapterIds.entries()) {
      await tx
        .update(chapters)
        .set({
          position: index + 1,
          updatedAt: new Date()
        })
        .where(and(eq(chapters.id, chapterId), eq(chapters.courseId, course.id)));
    }
  });

  const reordered = await db
    .select()
    .from(chapters)
    .where(eq(chapters.courseId, course.id))
    .orderBy(asc(chapters.position));

  void triggerWebRevalidation(['courses', `course:${course.slug}`]);

  return c.json({ chapters: reordered });
});

studioRoutes.delete('/courses/:courseRef/chapters/:chapterId', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);
  const chapterId = parseUuidParam(c.req.param('chapterId'), 'chapterId');

  const deletedRows = await db
    .delete(chapters)
    .where(and(eq(chapters.id, chapterId), eq(chapters.courseId, course.id)))
    .returning({ id: chapters.id });

  if (!deletedRows[0]) {
    throw new AppError('NOT_FOUND', 404, 'Chapter not found');
  }

  void triggerWebRevalidation(['courses', `course:${course.slug}`]);

  return c.json({ deletedChapterId: chapterId });
});