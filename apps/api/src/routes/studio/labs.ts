import { chapters, courseLabs, enrollments, labSubmissions, users } from '@tool-school/db';
import {
  AppError,
  createCourseLabSchema,
  reorderLabsSchema,
  reviewLabSubmissionSchema,
  studioLabSubmissionsQuerySchema,
  updateCourseLabSchema
} from '@tool-school/shared';
import { and, asc, desc, eq, inArray, max, ne, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../../env';
import { db } from '../../lib/db';
import { runGithubLabPrecheck } from '../../lib/lab-precheck';
import { enqueueLifecycleNotification } from '../../lib/notifications';
import { enforceFixedWindowRateLimit } from '../../lib/rate-limit';
import { enqueueChapterIndexJob } from '../../lib/queue';
import { triggerWebRevalidation } from '../../lib/revalidate';
import { parseJsonBody, parseQueryParams, parseUuidParam } from '../../lib/validation';
import { getAuthenticatedUser } from '../../middleware/auth';
import type { AppBindings } from '../../types';
import { assertChapterBelongsToCourse, loadOwnedCourse } from './helpers';

export const studioLabRoutes = new Hono<AppBindings>({ strict: false });

studioLabRoutes.get('/courses/:courseRef/labs', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);

  const [labs, enrolledRows, subStatsRows] = await Promise.all([
    db
      .select()
      .from(courseLabs)
      .where(eq(courseLabs.courseId, course.id))
      .orderBy(asc(courseLabs.position)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(enrollments)
      .where(and(eq(enrollments.courseId, course.id), eq(enrollments.status, 'ACTIVE'))),
    db
      .select({
        labId: labSubmissions.labId,
        status: labSubmissions.status,
        count: sql<number>`count(*)::int`
      })
      .from(labSubmissions)
      .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
      .where(eq(courseLabs.courseId, course.id))
      .groupBy(labSubmissions.labId, labSubmissions.status)
  ]);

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

studioLabRoutes.post('/courses/:courseRef/labs', async (c) => {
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

studioLabRoutes.patch('/courses/:courseRef/labs/reorder', async (c) => {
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
  const finalCaseFragments: SQL[] = [sql`(case`];
  for (const [index, labId] of body.labIds.entries()) {
    finalCaseFragments.push(sql`when ${courseLabs.id} = ${labId}::uuid then ${index + 1}`);
  }
  finalCaseFragments.push(sql`else ${courseLabs.position} end)`);
  const finalPositionExpr = sql.join(finalCaseFragments, sql.raw(' '));

  await db.transaction(async (tx) => {
    await tx
      .update(courseLabs)
      .set({ position: sql`-${courseLabs.position} - 1000`, updatedAt: now })
      .where(eq(courseLabs.courseId, course.id));

    await tx
      .update(courseLabs)
      .set({ position: finalPositionExpr, updatedAt: now })
      .where(and(eq(courseLabs.courseId, course.id), inArray(courseLabs.id, body.labIds)));
  });

  const reordered = await db
    .select()
    .from(courseLabs)
    .where(eq(courseLabs.courseId, course.id))
    .orderBy(asc(courseLabs.position));

  void triggerWebRevalidation(['courses', `course:${course.slug}`]);

  return c.json({ labs: reordered });
});

studioLabRoutes.patch('/courses/:courseRef/labs/:labId', async (c) => {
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

studioLabRoutes.delete('/courses/:courseRef/labs/:labId', async (c) => {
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

studioLabRoutes.get('/courses/:courseRef/lab-submissions', async (c) => {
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
        precheckJson: labSubmissions.precheckJson,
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

studioLabRoutes.patch('/courses/:courseRef/lab-submissions/:submissionId', async (c) => {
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
      appealReason: null,
      appealedAt: null,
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

studioLabRoutes.post('/courses/:courseRef/lab-submissions/:submissionId/precheck', async (c) => {
  const user = getAuthenticatedUser(c);
  await enforceFixedWindowRateLimit({
    key: `ts:studio:lab-precheck:rl:${user.id}`,
    limit: 15,
    windowSeconds: 60,
    message: 'Too many manual GitHub pre-check requests. Please wait a minute.'
  });
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);
  const submissionId = parseUuidParam(c.req.param('submissionId'), 'submissionId');

  const existingRows = await db
    .select({
      id: labSubmissions.id,
      repoUrl: labSubmissions.repoUrl,
      checkedItems: labSubmissions.checkedItems
    })
    .from(labSubmissions)
    .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
    .where(and(eq(labSubmissions.id, submissionId), eq(courseLabs.courseId, course.id)))
    .limit(1);

  const submission = existingRows[0];
  if (!submission) {
    throw new AppError('NOT_FOUND', 404, 'Lab submission not found for this course');
  }

  const precheck = await runGithubLabPrecheck(
    submission.repoUrl,
    submission.checkedItems.length
  );

  await db
    .update(labSubmissions)
    .set({ precheckJson: precheck })
    .where(eq(labSubmissions.id, submission.id));

  return c.json({ precheck });
});
