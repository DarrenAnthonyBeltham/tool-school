import { courseLabs, courses, labSubmissions, users } from '@tool-school/db';
import {
  appealLabSubmissionSchema,
  AppError,
  labShowcaseQuerySchema,
  submitLabSchema
} from '@tool-school/shared';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { db } from '../lib/db';
import { hasActiveEnrollmentCached } from '../lib/enrollment-cache';
import { persistLabPrecheckReport } from '../lib/lab-grade-worker';
import { enqueueLabGradeJob } from '../lib/queue';
import { enqueueLifecycleNotification } from '../lib/notifications';
import { enforceFixedWindowRateLimit } from '../lib/rate-limit';
import { parseJsonBody, parseQueryParams, parseUuidParam } from '../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../middleware/auth';
import type { AppBindings } from '../types';

export const labRoutes = new Hono<AppBindings>();

const LAB_APPEAL_RATE_LIMIT_PER_HOUR = 5;
const LAB_APPEAL_WINDOW_SECONDS = 3600;

async function assertLabAppealRateLimit(userId: string): Promise<void> {
  await enforceFixedWindowRateLimit({
    key: `ts:labs:appeal:rl:${userId}`,
    limit: LAB_APPEAL_RATE_LIMIT_PER_HOUR,
    windowSeconds: LAB_APPEAL_WINDOW_SECONDS,
    message: 'Too many lab appeal requests. Please wait before appealing again.'
  });
}

labRoutes.get('/showcase', async (c) => {
  const { category, level, limit, offset } = parseQueryParams(c, labShowcaseQuerySchema);

  const conditions = [
    eq(labSubmissions.status, 'PASSED'),
    eq(labSubmissions.isShowcased, true),
    eq(courses.status, 'PUBLISHED')
  ];
  if (category) {
    conditions.push(eq(courses.category, category));
  }
  if (level) {
    conditions.push(eq(courses.level, level));
  }
  const whereClause = and(...conditions);

  const [rows, countRows] = await Promise.all([
    db
      .select({
        id: labSubmissions.id,
        labTitle: courseLabs.title,
        labSummary: courseLabs.summary,
        courseSlug: courses.slug,
        courseTitle: courses.title,
        courseCategory: courses.category,
        courseLevel: courses.level,
        builderUserId: users.id,
        builderName: users.name,
        repoUrl: labSubmissions.repoUrl,
        liveUrl: labSubmissions.liveUrl,
        reviewedAt: labSubmissions.reviewedAt
      })
      .from(labSubmissions)
      .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
      .innerJoin(courses, eq(courseLabs.courseId, courses.id))
      .innerJoin(users, eq(labSubmissions.userId, users.id))
      .where(whereClause)
      .orderBy(desc(labSubmissions.reviewedAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(labSubmissions)
      .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
      .innerJoin(courses, eq(courseLabs.courseId, courses.id))
      .where(whereClause)
  ]);

  const total = countRows[0]?.total ?? 0;

  c.header('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=120');

  return c.json({
    items: rows,
    pagination: {
      limit,
      offset,
      total,
      hasMore: offset + rows.length < total
    }
  });
});

labRoutes.get('/course/:courseSlug', async (c) => {
  const courseSlug = c.req.param('courseSlug');
  const user = c.get('user');

  const courseRows = await db
    .select({
      id: courses.id,
      slug: courses.slug,
      creatorId: courses.creatorId,
      status: courses.status
    })
    .from(courses)
    .where(eq(courses.slug, courseSlug))
    .limit(1);

  const course = courseRows[0];
  if (!course) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const isPrivileged = Boolean(
    user && (user.role === 'ADMIN' || user.id === course.creatorId)
  );
  if (course.status !== 'PUBLISHED' && !isPrivileged) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const [labs, hasEnrollment] = await Promise.all([
    db
      .select()
      .from(courseLabs)
      .where(eq(courseLabs.courseId, course.id))
      .orderBy(asc(courseLabs.position)),
    user ? hasActiveEnrollmentCached(user.id, course.id) : Promise.resolve(false)
  ]);

  const canAccess = isPrivileged || hasEnrollment;
  const labIds = labs.map((item) => item.id);

  const submissions =
    user && labIds.length > 0
      ? await db
          .select()
          .from(labSubmissions)
          .where(
            and(eq(labSubmissions.userId, user.id), inArray(labSubmissions.labId, labIds))
          )
      : [];

  const submissionMap = new Map(submissions.map((item) => [item.labId, item]));

  return c.json({
    canAccess,
    items: labs.map((lab) => ({
      id: lab.id,
      courseId: lab.courseId,
      chapterId: lab.chapterId,
      position: lab.position,
      title: lab.title,
      slug: lab.slug,
      summary: lab.summary,
      instructionsMd: canAccess ? lab.instructionsMd : null,
      starterRepoUrl: canAccess ? lab.starterRepoUrl : null,
      deliverableChecklist: lab.deliverableChecklist,
      estimatedMinutes: lab.estimatedMinutes,
      submission: canAccess ? (submissionMap.get(lab.id) ?? null) : null
    }))
  });
});

labRoutes.put('/:labId/submit', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const labId = parseUuidParam(c.req.param('labId'), 'labId');
  const body = await parseJsonBody(c, submitLabSchema);

  const labRows = await db
    .select({
      lab: courseLabs,
      courseTitle: courses.title,
      courseSlug: courses.slug,
      courseCreatorId: courses.creatorId
    })
    .from(courseLabs)
    .innerJoin(courses, eq(courseLabs.courseId, courses.id))
    .where(eq(courseLabs.id, labId))
    .limit(1);

  const record = labRows[0];
  if (!record) {
    throw new AppError('NOT_FOUND', 404, 'Hands-on lab not found');
  }

  const isPrivileged = user.role === 'ADMIN' || user.id === record.courseCreatorId;
  const enrolled = isPrivileged
    ? true
    : await hasActiveEnrollmentCached(user.id, record.lab.courseId);

  if (!enrolled) {
    throw new AppError(
      'FORBIDDEN',
      403,
      'An active course enrollment is required to submit this hands-on lab'
    );
  }

  const validChecklistSet = new Set(record.lab.deliverableChecklist);
  const sanitizedChecked = Array.from(
    new Set(body.checkedItems.filter((item) => validChecklistSet.has(item)))
  );

  const now = new Date();
  const normalizedLiveUrl = body.liveUrl?.trim() ? body.liveUrl.trim() : null;
  const isShowcased = Boolean(body.isShowcased);

  const upserted = await db
    .insert(labSubmissions)
    .values({
      labId,
      userId: user.id,
      repoUrl: body.repoUrl,
      liveUrl: normalizedLiveUrl,
      notes: body.notes,
      checkedItems: sanitizedChecked,
      isShowcased,
      status: 'SUBMITTED',
      reviewerFeedback: null,
      appealReason: null,
      appealedAt: null,
      submittedAt: now,
      reviewedAt: null
    })
    .onConflictDoUpdate({
      target: [labSubmissions.labId, labSubmissions.userId],
      set: {
        repoUrl: body.repoUrl,
        liveUrl: normalizedLiveUrl,
        notes: body.notes,
        checkedItems: sanitizedChecked,
        isShowcased,
        status: 'SUBMITTED',
        reviewerFeedback: null,
        appealReason: null,
        appealedAt: null,
        precheckJson: null,
        submittedAt: now,
        reviewedAt: null
      }
    })
    .returning();

  const savedSubmission = upserted[0];
  if (savedSubmission && env.NODE_ENV !== 'test') {
    const queued = await enqueueLabGradeJob({
      submissionId: savedSubmission.id,
      labId,
      userId: user.id,
      repoUrl: body.repoUrl,
      checkedCount: sanitizedChecked.length,
      submittedAtIso: now.toISOString()
    });
    if (!queued) {
      void persistLabPrecheckReport({
        submissionId: savedSubmission.id,
        submittedAt: now,
        repoUrl: body.repoUrl,
        checkedCount: sanitizedChecked.length
      }).catch(() => undefined);
    }
  }

  if (savedSubmission && record.courseCreatorId !== user.id) {
    const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
    const studioUrl = `${appUrl}/studio/courses/${record.lab.courseId}`;
    await enqueueLifecycleNotification({
      userId: record.courseCreatorId,
      eventType: 'PROGRESS_NUDGE',
      idempotencyKey: `CREATOR_LAB_SUBMITTED:${savedSubmission.id}:${now.getTime()}`,
      subject: `New Lab Submission to Review: ${record.lab.title}`,
      textBody: `${user.name} submitted "${record.lab.title}" in ${record.courseTitle}. Please review within the 48-hour SLA.`,
      actionUrl: studioUrl,
      actionLabel: 'Open Review Queue',
      templateParams: [user.name, record.lab.title, studioUrl]
    });
  }

  return c.json({
    submission: savedSubmission
  });
});

labRoutes.post('/submissions/:submissionId/appeal', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  await assertLabAppealRateLimit(user.id);

  const submissionId = parseUuidParam(c.req.param('submissionId'), 'submissionId');
  const body = await parseJsonBody(c, appealLabSubmissionSchema);

  const rows = await db
    .select()
    .from(labSubmissions)
    .where(and(eq(labSubmissions.id, submissionId), eq(labSubmissions.userId, user.id)))
    .limit(1);

  const submission = rows[0];
  if (!submission) {
    throw new AppError('NOT_FOUND', 404, 'Lab submission not found');
  }

  if (submission.status === 'PASSED') {
    throw new AppError('CONFLICT', 409, 'Passed lab submissions do not require an appeal');
  }

  if (submission.status !== 'NEEDS_REVISION') {
    throw new AppError(
      'CONFLICT',
      409,
      'Only lab submissions marked as Needs Revision can be appealed. Pending submissions exceeding 48 hours automatically escalate to the Admin SLA queue.'
    );
  }

  if (submission.appealedAt !== null) {
    throw new AppError('CONFLICT', 409, 'An appeal is already open for this submission');
  }

  const now = new Date();
  const updated = await db
    .update(labSubmissions)
    .set({
      appealReason: body.reason,
      appealedAt: now,
      appealCount: submission.appealCount + 1
    })
    .where(eq(labSubmissions.id, submissionId))
    .returning();

  return c.json({
    appealed: true,
    submission: updated[0]
  });
});
