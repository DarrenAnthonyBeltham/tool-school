import {
  chapterProgress,
  chapters,
  courseReviews,
  courses,
  enrollments,
  reviewReports,
  users
} from '@tool-school/db';
import {
  AppError,
  courseReviewsQuerySchema,
  moderateCourseReviewSchema,
  reportCourseReviewSchema,
  upsertCourseReviewSchema
} from '@tool-school/shared';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../lib/db';
import { hasActiveEnrollmentCached } from '../lib/enrollment-cache';
import { redis } from '../lib/redis';
import { triggerWebRevalidation } from '../lib/revalidate';
import { parseJsonBody, parseQueryParams, parseUuidParam } from '../lib/validation';
import { getAuthenticatedUser, requireAuth, requireRole } from '../middleware/auth';
import type { AppBindings } from '../types';

export const reviewRoutes = new Hono<AppBindings>();

const AUTO_HIDE_REPORT_THRESHOLD = 5;
const REVIEW_REPORT_RATE_LIMIT_PER_HOUR = 10;
const REVIEW_REPORT_WINDOW_SECONDS = 3600;
const reviewReportRateFallback = new Map<string, { count: number; expiresAt: number }>();

async function assertReviewReportRateLimit(userId: string): Promise<void> {
  const bucketKey = `ts:reviews:report:rl:${userId}`;
  try {
    const count = await redis.incr(bucketKey);
    if (count === 1) {
      await redis.expire(bucketKey, REVIEW_REPORT_WINDOW_SECONDS);
    }
    if (count > REVIEW_REPORT_RATE_LIMIT_PER_HOUR) {
      throw new AppError(
        'RATE_LIMITED',
        429,
        'Too many review reports submitted. Please wait before reporting again.'
      );
    }
    return;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
  }

  const now = Date.now();
  const existing = reviewReportRateFallback.get(bucketKey);
  if (!existing || existing.expiresAt <= now) {
    reviewReportRateFallback.set(bucketKey, {
      count: 1,
      expiresAt: now + REVIEW_REPORT_WINDOW_SECONDS * 1000
    });
    return;
  }
  existing.count += 1;
  if (existing.count > REVIEW_REPORT_RATE_LIMIT_PER_HOUR) {
    throw new AppError(
      'RATE_LIMITED',
      429,
      'Too many review reports submitted. Please wait before reporting again.'
    );
  }
}

async function getViewerReviewEligibility(userId: string, courseId: string, creatorId: string) {
  if (userId === creatorId) {
    return {
      canReview: false,
      reason: 'Course creators cannot review their own course.',
      completedChapters: 0,
      requiredChapters: 0,
      totalChapters: 0,
      isActivelyEnrolled: false
    };
  }

  const [isActivelyEnrolled, courseChapterRows] = await Promise.all([
    hasActiveEnrollmentCached(userId, courseId),
    db
      .select({ id: chapters.id })
      .from(chapters)
      .where(eq(chapters.courseId, courseId))
  ]);

  const totalChapters = courseChapterRows.length;
  const requiredChapters = totalChapters > 0 ? Math.max(1, Math.ceil(totalChapters * 0.25)) : 0;

  if (!isActivelyEnrolled) {
    return {
      canReview: false,
      reason: 'An active course enrollment is required to submit a verified review.',
      completedChapters: 0,
      requiredChapters,
      totalChapters,
      isActivelyEnrolled: false
    };
  }

  const chapterIds = courseChapterRows.map((row) => row.id);
  const completedRows =
    chapterIds.length > 0
      ? await db
          .select({ id: chapterProgress.id })
          .from(chapterProgress)
          .where(
            and(
              eq(chapterProgress.userId, userId),
              inArray(chapterProgress.chapterId, chapterIds),
              eq(chapterProgress.isCompleted, true)
            )
          )
      : [];

  const completedChapters = completedRows.length;
  if (completedChapters < requiredChapters) {
    return {
      canReview: false,
      reason: `Complete at least ${requiredChapters} chapter${requiredChapters === 1 ? '' : 's'} (25% of this playbook) before submitting a review (${completedChapters}/${requiredChapters} completed).`,
      completedChapters,
      requiredChapters,
      totalChapters,
      isActivelyEnrolled: true
    };
  }

  return {
    canReview: true,
    reason: null,
    completedChapters,
    requiredChapters,
    totalChapters,
    isActivelyEnrolled: true
  };
}

reviewRoutes.get('/course/:courseSlug', async (c) => {
  const courseSlug = c.req.param('courseSlug');
  const query = parseQueryParams(c, courseReviewsQuerySchema);
  const viewer = c.get('user');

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
  if (!course || course.status !== 'PUBLISHED') {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const visibleCondition = and(
    eq(courseReviews.courseId, course.id),
    eq(courseReviews.isHidden, false)
  );

  const [pagedReviews, ratingStatsRows, viewerReviewRows, eligibility] = await Promise.all([
    db
      .select({
        id: courseReviews.id,
        userId: courseReviews.userId,
        authorName: users.name,
        authorAvatarUrl: users.avatarUrl,
        rating: courseReviews.rating,
        headline: courseReviews.headline,
        body: courseReviews.body,
        storedVerified: courseReviews.verifiedEnrollment,
        enrollmentStatus: enrollments.status,
        createdAt: courseReviews.createdAt,
        updatedAt: courseReviews.updatedAt
      })
      .from(courseReviews)
      .innerJoin(users, eq(courseReviews.userId, users.id))
      .leftJoin(
        enrollments,
        and(
          eq(enrollments.userId, courseReviews.userId),
          eq(enrollments.courseId, courseReviews.courseId)
        )
      )
      .where(visibleCondition)
      .orderBy(desc(courseReviews.createdAt))
      .limit(query.limit)
      .offset(query.offset),
    db
      .select({
        rating: courseReviews.rating,
        count: sql<number>`count(*)::int`
      })
      .from(courseReviews)
      .where(visibleCondition)
      .groupBy(courseReviews.rating),
    viewer
      ? db
          .select({
            id: courseReviews.id,
            authorName: users.name,
            authorAvatarUrl: users.avatarUrl,
            rating: courseReviews.rating,
            headline: courseReviews.headline,
            body: courseReviews.body,
            verifiedEnrollment: courseReviews.verifiedEnrollment,
            createdAt: courseReviews.createdAt,
            updatedAt: courseReviews.updatedAt
          })
          .from(courseReviews)
          .innerJoin(users, eq(courseReviews.userId, users.id))
          .where(
            and(
              eq(courseReviews.courseId, course.id),
              eq(courseReviews.userId, viewer.id)
            )
          )
          .limit(1)
      : Promise.resolve([]),
    viewer
      ? getViewerReviewEligibility(viewer.id, course.id, course.creatorId)
      : Promise.resolve({
          canReview: false,
          reason: null,
          completedChapters: 0,
          requiredChapters: 0,
          totalChapters: 0,
          isActivelyEnrolled: false
        })
  ]);

  const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let ratingSum = 0;
  let reviewCount = 0;

  for (const row of ratingStatsRows) {
    if (row.rating >= 1 && row.rating <= 5) {
      const bucket = row.rating as 1 | 2 | 3 | 4 | 5;
      distribution[bucket] = row.count;
      ratingSum += row.rating * row.count;
      reviewCount += row.count;
    }
  }

  const averageRating =
    reviewCount === 0 ? null : Number((ratingSum / reviewCount).toFixed(2));

  const items = pagedReviews.map((review) => ({
    id: review.id,
    authorName: review.authorName,
    authorAvatarUrl: review.authorAvatarUrl,
    rating: review.rating,
    headline: review.headline,
    body: review.body,
    verifiedEnrollment: Boolean(
      review.storedVerified && review.enrollmentStatus === 'ACTIVE'
    ),
    isMine: Boolean(viewer && review.userId === viewer.id),
    createdAt: review.createdAt,
    updatedAt: review.updatedAt
  }));

  const viewerReviewRecord = viewerReviewRows[0]
    ? {
        ...viewerReviewRows[0],
        verifiedEnrollment: Boolean(
          viewerReviewRows[0].verifiedEnrollment && eligibility.isActivelyEnrolled
        ),
        isMine: true
      }
    : null;

  return c.json({
    summary: {
      averageRating,
      reviewCount,
      distribution
    },
    canReview: eligibility.canReview,
    reviewEligibility: {
      canReview: eligibility.canReview,
      reason: eligibility.reason,
      completedChapters: eligibility.completedChapters,
      requiredChapters: eligibility.requiredChapters,
      totalChapters: eligibility.totalChapters
    },
    viewerReview: viewerReviewRecord,
    pagination: {
      limit: query.limit,
      offset: query.offset,
      total: reviewCount,
      hasMore: query.offset + items.length < reviewCount
    },
    items
  });
});

reviewRoutes.put('/course/:courseSlug', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const courseSlug = c.req.param('courseSlug');
  const body = await parseJsonBody(c, upsertCourseReviewSchema);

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
  if (!course || course.status !== 'PUBLISHED') {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const eligibility = await getViewerReviewEligibility(user.id, course.id, course.creatorId);
  if (!eligibility.canReview) {
    throw new AppError(
      'FORBIDDEN',
      403,
      eligibility.reason ?? 'You are not eligible to review this course yet'
    );
  }

  const now = new Date();
  const normalizedHeadline = body.headline?.trim() ? body.headline.trim() : null;

  const upserted = await db
    .insert(courseReviews)
    .values({
      userId: user.id,
      courseId: course.id,
      rating: body.rating,
      headline: normalizedHeadline,
      body: body.body,
      verifiedEnrollment: true,
      createdAt: now,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: [courseReviews.userId, courseReviews.courseId],
      set: {
        rating: body.rating,
        headline: normalizedHeadline,
        body: body.body,
        verifiedEnrollment: true,
        updatedAt: now
      }
    })
    .returning({
      id: courseReviews.id,
      rating: courseReviews.rating,
      headline: courseReviews.headline,
      body: courseReviews.body,
      verifiedEnrollment: courseReviews.verifiedEnrollment,
      createdAt: courseReviews.createdAt,
      updatedAt: courseReviews.updatedAt
    });

  await triggerWebRevalidation(['courses', `course:${course.slug}`]);

  return c.json({
    review: upserted[0]
  });
});

reviewRoutes.delete('/course/:courseSlug', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const courseSlug = c.req.param('courseSlug');

  const courseRows = await db
    .select({ id: courses.id, slug: courses.slug })
    .from(courses)
    .where(eq(courses.slug, courseSlug))
    .limit(1);

  const course = courseRows[0];
  if (!course) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  await db
    .delete(courseReviews)
    .where(and(eq(courseReviews.userId, user.id), eq(courseReviews.courseId, course.id)));

  await triggerWebRevalidation(['courses', `course:${course.slug}`]);

  return c.json({ deleted: true });
});

reviewRoutes.post('/:reviewId/report', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  await assertReviewReportRateLimit(user.id);

  const reviewId = parseUuidParam(c.req.param('reviewId'), 'reviewId');
  const body = await parseJsonBody(c, reportCourseReviewSchema);

  const rows = await db
    .select({
      id: courseReviews.id,
      userId: courseReviews.userId
    })
    .from(courseReviews)
    .where(eq(courseReviews.id, reviewId))
    .limit(1);

  const target = rows[0];
  if (!target) {
    throw new AppError('NOT_FOUND', 404, 'Review not found');
  }

  if (target.userId === user.id) {
    throw new AppError('CONFLICT', 409, 'You cannot report your own review');
  }

  const result = await db.transaction(async (tx) => {
    const insertedReport = await tx
      .insert(reviewReports)
      .values({
        reviewId,
        reporterId: user.id,
        reason: body.reason
      })
      .onConflictDoNothing({
        target: [reviewReports.reviewId, reviewReports.reporterId]
      })
      .returning({ id: reviewReports.id });

    if (insertedReport.length === 0) {
      throw new AppError('CONFLICT', 409, 'You have already reported this review');
    }

    const distinctCountRows = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(reviewReports)
      .where(eq(reviewReports.reviewId, reviewId));

    const distinctReportCount = distinctCountRows[0]?.total ?? 1;
    const shouldAutoHide = distinctReportCount >= AUTO_HIDE_REPORT_THRESHOLD;

    const updated = await tx
      .update(courseReviews)
      .set({
        reportCount: distinctReportCount,
        isHidden: shouldAutoHide ? true : undefined,
        updatedAt: new Date()
      })
      .where(eq(courseReviews.id, reviewId))
      .returning({
        id: courseReviews.id,
        reportCount: courseReviews.reportCount,
        isHidden: courseReviews.isHidden
      });

    return {
      review: updated[0],
      distinctReportCount,
      shouldAutoHide
    };
  });

  c.get('logger').info(
    {
      reviewId,
      reportedBy: user.id,
      reason: body.reason,
      reportCount: result.distinctReportCount,
      autoHidden: result.shouldAutoHide
    },
    'course_review_reported'
  );

  return c.json({
    reported: true,
    review: result.review
  });
});

reviewRoutes.patch(
  '/:reviewId/moderation',
  requireAuth,
  requireRole(['ADMIN']),
  async (c) => {
    const reviewId = parseUuidParam(c.req.param('reviewId'), 'reviewId');
    const body = await parseJsonBody(c, moderateCourseReviewSchema);

    const updated = await db
      .update(courseReviews)
      .set({
        isHidden: body.isHidden,
        updatedAt: new Date()
      })
      .where(eq(courseReviews.id, reviewId))
      .returning({
        id: courseReviews.id,
        isHidden: courseReviews.isHidden,
        reportCount: courseReviews.reportCount
      });

    if (!updated[0]) {
      throw new AppError('NOT_FOUND', 404, 'Review not found');
    }

    return c.json({ review: updated[0] });
  }
);
