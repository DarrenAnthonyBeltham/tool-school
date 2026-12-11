import {
  aiUsageLogs,
  chapters,
  courseLabs,
  courses,
  creatorPayoutLedger,
  enrollments,
  labSubmissions,
  orders,
  users
} from '@tool-school/db';
import {
  AppError,
  canManageCourse,
  createChapterSchema,
  createCourseLabSchema,
  createCourseSchema,
  createPdfUploadUrlSchema,
  reorderChaptersSchema,
  reorderLabsSchema,
  reviewLabSubmissionSchema,
  slugSchema,
  studioLabSubmissionsQuerySchema,
  updateChapterSchema,
  updateCourseLabSchema,
  updateCourseSchema,
  uuidParamSchema
} from '@tool-school/shared';
import { and, asc, desc, eq, inArray, max, ne, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { db } from '../lib/db';
import { enqueueLifecycleNotification } from '../lib/notifications';
import { enqueueChapterIndexJob } from '../lib/queue';
import { triggerWebRevalidation } from '../lib/revalidate';
import { createChapterPdfUploadUrl } from '../lib/s3';
import { parseJsonBody, parseQueryParams, parseUuidParam } from '../lib/validation';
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
      qualityScorecard: {
        passRatePercent: null,
        avgReviewLatencyHours: null,
        overdueSubmissionsCount: 0,
        totalReviewedSubmissions: 0,
        pendingReviewCount: 0
      },
      topAskedChapters: []
    });
  }

  const slaCutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);

  const [ledgerRows, enrollmentRows, publishedRows, topAskedChapters, labReviewRows] =
    await Promise.all([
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
        .limit(5),
      db
        .select({
          status: labSubmissions.status,
          submittedAt: labSubmissions.submittedAt,
          reviewedAt: labSubmissions.reviewedAt
        })
        .from(labSubmissions)
        .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
        .where(inArray(courseLabs.courseId, courseIds))
    ]);

  let passedCount = 0;
  let reviewedCount = 0;
  let pendingReviewCount = 0;
  let overdueSubmissionsCount = 0;
  let totalLatencyHours = 0;
  let latencySamples = 0;

  for (const row of labReviewRows) {
    if (row.status === 'SUBMITTED') {
      pendingReviewCount += 1;
      if (new Date(row.submittedAt).getTime() < slaCutoff.getTime()) {
        overdueSubmissionsCount += 1;
      }
    } else {
      reviewedCount += 1;
      if (row.status === 'PASSED') {
        passedCount += 1;
      }
      if (row.reviewedAt) {
        const diffHours = Math.max(
          0,
          (new Date(row.reviewedAt).getTime() - new Date(row.submittedAt).getTime()) /
            (60 * 60 * 1000)
        );
        totalLatencyHours += diffHours;
        latencySamples += 1;
      }
    }
  }

  return c.json({
    summary: {
      grossSalesIdr: ledgerRows[0]?.grossSalesIdr ?? 0,
      platformFeeIdr: ledgerRows[0]?.platformFeeIdr ?? 0,
      netEarningsIdr: ledgerRows[0]?.netEarningsIdr ?? 0,
      activeEnrollments: enrollmentRows[0]?.activeEnrollments ?? 0,
      publishedCourses: publishedRows[0]?.publishedCourses ?? 0
    },
    qualityScorecard: {
      passRatePercent:
        reviewedCount === 0 ? null : Math.round((passedCount / reviewedCount) * 100),
      avgReviewLatencyHours:
        latencySamples === 0
          ? null
          : Number((totalLatencyHours / latencySamples).toFixed(1)),
      overdueSubmissionsCount,
      totalReviewedSubmissions: reviewedCount,
      pendingReviewCount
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

studioRoutes.get('/pending-labs', async (c) => {
  const user = getAuthenticatedUser(c);
  const ownedCourses = await db
    .select({ id: courses.id })
    .from(courses)
    .where(user.role === 'ADMIN' ? undefined : eq(courses.creatorId, user.id));

  const courseIds = ownedCourses.map((item) => item.id);
  if (courseIds.length === 0) {
    return c.json({ items: [] });
  }

  const rows = await db
    .select({
      id: labSubmissions.id,
      labId: labSubmissions.labId,
      labTitle: courseLabs.title,
      courseId: courses.id,
      courseSlug: courses.slug,
      courseTitle: courses.title,
      studentName: users.name,
      studentEmail: users.email,
      repoUrl: labSubmissions.repoUrl,
      liveUrl: labSubmissions.liveUrl,
      notes: labSubmissions.notes,
      submittedAt: labSubmissions.submittedAt
    })
    .from(labSubmissions)
    .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
    .innerJoin(courses, eq(courseLabs.courseId, courses.id))
    .innerJoin(users, eq(labSubmissions.userId, users.id))
    .where(and(inArray(courses.id, courseIds), eq(labSubmissions.status, 'SUBMITTED')))
    .orderBy(asc(labSubmissions.submittedAt))
    .limit(50);

  const nowMs = Date.now();
  return c.json({
    items: rows.map((row) => {
      const hoursElapsed = Math.round(
        (nowMs - new Date(row.submittedAt).getTime()) / (60 * 60 * 1000)
      );
      return {
        ...row,
        hoursElapsed,
        isOverdue: hoursElapsed >= 48
      };
    })
  });
});

studioRoutes.get('/payouts', async (c) => {
  const user = getAuthenticatedUser(c);

  const rows = await db
    .select({
      id: creatorPayoutLedger.id,
      orderId: creatorPayoutLedger.orderId,
      courseTitle: courses.title,
      courseSlug: courses.slug,
      grossIdr: creatorPayoutLedger.grossIdr,
      platformFeeIdr: creatorPayoutLedger.platformFeeIdr,
      netIdr: creatorPayoutLedger.netIdr,
      orderStatus: orders.status,
      promoCode: orders.promoCode,
      createdAt: creatorPayoutLedger.createdAt
    })
    .from(creatorPayoutLedger)
    .innerJoin(orders, eq(creatorPayoutLedger.orderId, orders.id))
    .leftJoin(courses, eq(orders.courseId, courses.id))
    .where(user.role === 'ADMIN' ? undefined : eq(creatorPayoutLedger.creatorId, user.id))
    .orderBy(desc(creatorPayoutLedger.createdAt))
    .limit(100);

  return c.json({ items: rows });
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

async function assertChapterBelongsToCourse(
  courseId: string,
  chapterId: string | null | undefined
): Promise<string | null> {
  if (!chapterId) {
    return null;
  }

  const chapterRows = await db
    .select({ id: chapters.id })
    .from(chapters)
    .where(and(eq(chapters.id, chapterId), eq(chapters.courseId, courseId)))
    .limit(1);

  if (!chapterRows[0]) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Selected chapter does not belong to this course'
    );
  }

  return chapterId;
}

studioRoutes.get('/courses/:courseRef/labs', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);

  const [labs, enrolledRows] = await Promise.all([
    db
      .select()
      .from(courseLabs)
      .where(eq(courseLabs.courseId, course.id))
      .orderBy(asc(courseLabs.position)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(enrollments)
      .where(and(eq(enrollments.courseId, course.id), eq(enrollments.status, 'ACTIVE')))
  ]);

  const labIds = labs.map((item) => item.id);
  const subStatsRows =
    labIds.length > 0
      ? await db
          .select({
            labId: labSubmissions.labId,
            status: labSubmissions.status,
            count: sql<number>`count(*)::int`
          })
          .from(labSubmissions)
          .where(inArray(labSubmissions.labId, labIds))
          .groupBy(labSubmissions.labId, labSubmissions.status)
      : [];

  let submittedCount = 0;
  let passedCount = 0;
  let needsRevisionCount = 0;
  const perLabCounts = new Map<
    string,
    { submitted: number; passed: number; needsRevision: number }
  >();

  for (const row of subStatsRows) {
    const entry = perLabCounts.get(row.labId) ?? {
      submitted: 0,
      passed: 0,
      needsRevision: 0
    };
    if (row.status === 'SUBMITTED') {
      entry.submitted = row.count;
      submittedCount += row.count;
    } else if (row.status === 'PASSED') {
      entry.passed = row.count;
      passedCount += row.count;
    } else if (row.status === 'NEEDS_REVISION') {
      entry.needsRevision = row.count;
      needsRevisionCount += row.count;
    }
    perLabCounts.set(row.labId, entry);
  }

  return c.json({
    labs: labs.map((lab) => ({
      ...lab,
      submissionCounts: perLabCounts.get(lab.id) ?? {
        submitted: 0,
        passed: 0,
        needsRevision: 0
      }
    })),
    funnel: {
      enrolledCount: enrolledRows[0]?.count ?? 0,
      totalLabs: labs.length,
      pendingReviewCount: submittedCount,
      passedCount,
      needsRevisionCount,
      totalSubmissions: submittedCount + passedCount + needsRevisionCount
    }
  });
});

studioRoutes.post('/courses/:courseRef/labs', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);
  const body = await parseJsonBody(c, createCourseLabSchema);

  const verifiedChapterId = await assertChapterBelongsToCourse(course.id, body.chapterId);

  const maxPositionRows = await db
    .select({ maxPos: max(courseLabs.position) })
    .from(courseLabs)
    .where(eq(courseLabs.courseId, course.id));

  const nextPosition = body.position ?? ((maxPositionRows[0]?.maxPos ?? 0) + 1);
  const normalizedRepo = body.starterRepoUrl?.trim() ? body.starterRepoUrl.trim() : null;

  const inserted = await db
    .insert(courseLabs)
    .values({
      courseId: course.id,
      chapterId: verifiedChapterId,
      position: nextPosition,
      title: body.title,
      slug: body.slug,
      summary: body.summary,
      instructionsMd: body.instructionsMd,
      starterRepoUrl: normalizedRepo,
      deliverableChecklist: body.deliverableChecklist,
      estimatedMinutes: body.estimatedMinutes
    })
    .returning();

  void triggerWebRevalidation(['courses', `course:${course.slug}`]);
  const targetChapterId =
    verifiedChapterId ??
    (
      await db
        .select({ id: chapters.id })
        .from(chapters)
        .where(eq(chapters.courseId, course.id))
        .orderBy(asc(chapters.position))
        .limit(1)
    )[0]?.id;
  if (targetChapterId) {
    void enqueueChapterIndexJob({
      courseId: course.id,
      chapterId: targetChapterId,
      courseSlug: course.slug
    }).catch(() => undefined);
  }

  return c.json({ lab: inserted[0] }, 201);
});

studioRoutes.patch('/courses/:courseRef/labs/reorder', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);
  const body = await parseJsonBody(c, reorderLabsSchema);

  const existingLabs = await db
    .select({ id: courseLabs.id })
    .from(courseLabs)
    .where(eq(courseLabs.courseId, course.id));

  if (existingLabs.length !== body.labIds.length) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'labIds must contain every lab in this course'
    );
  }

  const existingSet = new Set(existingLabs.map((item) => item.id));
  if (
    new Set(body.labIds).size !== body.labIds.length ||
    body.labIds.some((id) => !existingSet.has(id))
  ) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'labIds contains invalid or duplicate lab identifiers'
    );
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    for (let i = 0; i < body.labIds.length; i += 1) {
      const labId = body.labIds[i];
      if (!labId) {
        continue;
      }
      await tx
        .update(courseLabs)
        .set({ position: -(i + 1), updatedAt: now })
        .where(and(eq(courseLabs.id, labId), eq(courseLabs.courseId, course.id)));
    }
    for (let i = 0; i < body.labIds.length; i += 1) {
      const labId = body.labIds[i];
      if (!labId) {
        continue;
      }
      await tx
        .update(courseLabs)
        .set({ position: i + 1, updatedAt: now })
        .where(and(eq(courseLabs.id, labId), eq(courseLabs.courseId, course.id)));
    }
  });

  const reordered = await db
    .select()
    .from(courseLabs)
    .where(eq(courseLabs.courseId, course.id))
    .orderBy(asc(courseLabs.position));

  void triggerWebRevalidation(['courses', `course:${course.slug}`]);

  return c.json({ labs: reordered });
});

studioRoutes.patch('/courses/:courseRef/labs/:labId', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);
  const labId = parseUuidParam(c.req.param('labId'), 'labId');
  const body = await parseJsonBody(c, updateCourseLabSchema);

  const existingRows = await db
    .select()
    .from(courseLabs)
    .where(and(eq(courseLabs.id, labId), eq(courseLabs.courseId, course.id)))
    .limit(1);

  const existing = existingRows[0];
  if (!existing) {
    throw new AppError('NOT_FOUND', 404, 'Lab not found');
  }

  let nextChapterId = existing.chapterId;
  if (body.chapterId !== undefined) {
    nextChapterId = await assertChapterBelongsToCourse(course.id, body.chapterId);
  }

  if (body.slug && body.slug !== existing.slug) {
    const slugConflict = await db
      .select({ id: courseLabs.id })
      .from(courseLabs)
      .where(
        and(
          eq(courseLabs.courseId, course.id),
          eq(courseLabs.slug, body.slug),
          ne(courseLabs.id, labId)
        )
      )
      .limit(1);

    if (slugConflict[0]) {
      throw new AppError('CONFLICT', 409, 'A lab with this slug already exists in this course');
    }
  }

  const normalizedRepo =
    body.starterRepoUrl === undefined
      ? existing.starterRepoUrl
      : body.starterRepoUrl?.trim()
        ? body.starterRepoUrl.trim()
        : null;

  const updated = await db
    .update(courseLabs)
    .set({
      chapterId: nextChapterId,
      title: body.title ?? existing.title,
      slug: body.slug ?? existing.slug,
      summary: body.summary ?? existing.summary,
      instructionsMd: body.instructionsMd ?? existing.instructionsMd,
      starterRepoUrl: normalizedRepo,
      deliverableChecklist: body.deliverableChecklist ?? existing.deliverableChecklist,
      estimatedMinutes: body.estimatedMinutes ?? existing.estimatedMinutes,
      position: body.position ?? existing.position,
      updatedAt: new Date()
    })
    .where(and(eq(courseLabs.id, labId), eq(courseLabs.courseId, course.id)))
    .returning();

  void triggerWebRevalidation(['courses', `course:${course.slug}`]);
  const targetChapterId =
    nextChapterId ??
    (
      await db
        .select({ id: chapters.id })
        .from(chapters)
        .where(eq(chapters.courseId, course.id))
        .orderBy(asc(chapters.position))
        .limit(1)
    )[0]?.id;
  if (targetChapterId) {
    void enqueueChapterIndexJob({
      courseId: course.id,
      chapterId: targetChapterId,
      courseSlug: course.slug
    }).catch(() => undefined);
  }

  return c.json({ lab: updated[0] });
});

studioRoutes.delete('/courses/:courseRef/labs/:labId', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);
  const labId = parseUuidParam(c.req.param('labId'), 'labId');

  const deletedRows = await db
    .delete(courseLabs)
    .where(and(eq(courseLabs.id, labId), eq(courseLabs.courseId, course.id)))
    .returning({ id: courseLabs.id });

  if (!deletedRows[0]) {
    throw new AppError('NOT_FOUND', 404, 'Lab not found');
  }

  void triggerWebRevalidation(['courses', `course:${course.slug}`]);

  return c.json({ deletedLabId: labId });
});

studioRoutes.get('/courses/:courseRef/lab-submissions', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);
  const query = parseQueryParams(c, studioLabSubmissionsQuerySchema);

  const conditions = [eq(courseLabs.courseId, course.id)];
  if (query.status) {
    conditions.push(eq(labSubmissions.status, query.status));
  }

  const whereClause = and(...conditions);

  const [rows, countRows] = await Promise.all([
    db
      .select({
        id: labSubmissions.id,
        labId: labSubmissions.labId,
        labTitle: courseLabs.title,
        labPosition: courseLabs.position,
        deliverableChecklist: courseLabs.deliverableChecklist,
        studentName: users.name,
        studentEmail: users.email,
        repoUrl: labSubmissions.repoUrl,
        liveUrl: labSubmissions.liveUrl,
        notes: labSubmissions.notes,
        checkedItems: labSubmissions.checkedItems,
        status: labSubmissions.status,
        reviewerFeedback: labSubmissions.reviewerFeedback,
        appealReason: labSubmissions.appealReason,
        appealedAt: labSubmissions.appealedAt,
        submittedAt: labSubmissions.submittedAt,
        reviewedAt: labSubmissions.reviewedAt
      })
      .from(labSubmissions)
      .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
      .innerJoin(users, eq(labSubmissions.userId, users.id))
      .where(whereClause)
      .orderBy(desc(labSubmissions.submittedAt))
      .limit(query.limit)
      .offset(query.offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(labSubmissions)
      .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
      .where(whereClause)
  ]);

  const total = countRows[0]?.total ?? 0;

  return c.json({
    submissions: rows,
    pagination: {
      limit: query.limit,
      offset: query.offset,
      total,
      hasMore: query.offset + rows.length < total
    }
  });
});

studioRoutes.patch('/courses/:courseRef/lab-submissions/:submissionId', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);
  const submissionId = parseUuidParam(c.req.param('submissionId'), 'submissionId');
  const body = await parseJsonBody(c, reviewLabSubmissionSchema);

  const existingRows = await db
    .select({
      submission: labSubmissions,
      labTitle: courseLabs.title,
      studentName: users.name
    })
    .from(labSubmissions)
    .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
    .innerJoin(users, eq(labSubmissions.userId, users.id))
    .where(and(eq(labSubmissions.id, submissionId), eq(courseLabs.courseId, course.id)))
    .limit(1);

  const record = existingRows[0];
  if (!record) {
    throw new AppError('NOT_FOUND', 404, 'Lab submission not found for this course');
  }

  const reviewedAt = new Date();
  const feedback =
    body.reviewerFeedback?.trim() ||
    (body.status === 'PASSED'
      ? 'Reviewed and verified by course creator.'
      : 'Please address the requested changes and resubmit.');

  const updated = await db
    .update(labSubmissions)
    .set({
      status: body.status,
      reviewerFeedback: feedback,
      reviewedAt
    })
    .where(eq(labSubmissions.id, submissionId))
    .returning();

  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  const learnUrl = `${appUrl}/learn/${course.slug}`;

  if (body.status === 'PASSED') {
    await enqueueLifecycleNotification({
      userId: record.submission.userId,
      eventType: 'LAB_COMPLETED',
      idempotencyKey: `LAB_COMPLETED:${record.submission.id}:${reviewedAt.getTime()}`,
      subject: `Lab Verified: ${record.labTitle}`,
      textBody: `Nice work, ${record.studentName}! Your submission for "${record.labTitle}" in ${course.title} passed creator review.\n\nReviewer feedback: ${feedback}`,
      actionUrl: learnUrl,
      actionLabel: 'Continue Course & Claim Certificate',
      templateParams: [record.studentName, record.labTitle, learnUrl]
    });
  } else {
    await enqueueLifecycleNotification({
      userId: record.submission.userId,
      eventType: 'PROGRESS_NUDGE',
      idempotencyKey: `LAB_REVISION:${record.submission.id}:${reviewedAt.getTime()}`,
      subject: `Revision Requested: ${record.labTitle}`,
      textBody: `Hi ${record.studentName}, your submission for "${record.labTitle}" in ${course.title} needs a few updates before approval.\n\nCreator feedback: ${feedback}`,
      actionUrl: learnUrl,
      actionLabel: 'Update & Resubmit Lab',
      templateParams: [record.studentName, record.labTitle, learnUrl]
    });
  }

  return c.json({ submission: updated[0] });
});