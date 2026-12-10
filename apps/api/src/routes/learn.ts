import {
  certificates,
  chapterProgress,
  chapters,
  courseLabs,
  courses,
  labSubmissions,
  users
} from '@tool-school/db';
import {
  AppError,
  canReadChapter,
  updateChapterProgressSchema
} from '@tool-school/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../lib/db';
import { hasActiveEnrollmentCached } from '../lib/enrollment-cache';
import { getApiPlanDefinition } from '../lib/plans';
import { createChapterPdfDownloadUrl } from '../lib/s3';
import { parseJsonBody, parseUuidParam } from '../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../middleware/auth';
import type { AppBindings } from '../types';

export const learnRoutes = new Hono<AppBindings>();

learnRoutes.get('/:courseSlug', async (c) => {
  const courseSlug = c.req.param('courseSlug');
  const user = c.get('user');

  const courseRows = await db
    .select()
    .from(courses)
    .where(eq(courses.slug, courseSlug))
    .limit(1);

  const course = courseRows[0];
  if (!course) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const isOwnerOrAdmin = Boolean(
    user && (user.role === 'ADMIN' || user.id === course.creatorId)
  );
  if (course.status !== 'PUBLISHED' && !isOwnerOrAdmin) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const [courseChapters, hasActiveEnrollment, freshUserRows, labs, existingCertRows] =
    await Promise.all([
      db
        .select()
        .from(chapters)
        .where(eq(chapters.courseId, course.id))
        .orderBy(asc(chapters.position)),
      user ? hasActiveEnrollmentCached(user.id, course.id) : Promise.resolve(false),
      user
        ? db
            .select({ planTier: users.planTier })
            .from(users)
            .where(eq(users.id, user.id))
            .limit(1)
        : Promise.resolve([]),
      db
        .select()
        .from(courseLabs)
        .where(eq(courseLabs.courseId, course.id))
        .orderBy(asc(courseLabs.position)),
      user
        ? db
            .select({
              id: certificates.id,
              certificateCode: certificates.certificateCode,
              issuedAt: certificates.issuedAt,
              completedChapters: certificates.completedChapters,
              completedLabs: certificates.completedLabs,
              averageQuizScore: certificates.averageQuizScore
            })
            .from(certificates)
            .where(and(eq(certificates.userId, user.id), eq(certificates.courseId, course.id)))
            .limit(1)
        : Promise.resolve([])
    ]);

  const effectiveEnrollment = hasActiveEnrollment || isOwnerOrAdmin;
  const labIds = labs.map((item) => item.id);
  const labSubRows =
    user && effectiveEnrollment && labIds.length > 0
      ? await db
          .select()
          .from(labSubmissions)
          .where(
            and(eq(labSubmissions.userId, user.id), inArray(labSubmissions.labId, labIds))
          )
      : [];
  const labSubMap = new Map(labSubRows.map((item) => [item.labId, item]));

  const viewerPlanTier = freshUserRows[0]?.planTier ?? user?.planTier ?? 'FREE';
  const viewerPlan = getApiPlanDefinition(viewerPlanTier);

  const progressRows = user
    ? await db
        .select({
          chapterId: chapterProgress.chapterId,
          isCompleted: chapterProgress.isCompleted,
          quizScore: chapterProgress.quizScore
        })
        .from(chapterProgress)
        .innerJoin(chapters, eq(chapterProgress.chapterId, chapters.id))
        .where(and(eq(chapterProgress.userId, user.id), eq(chapters.courseId, course.id)))
    : [];

  const progressMap = new Map(
    progressRows.map((row) => [
      row.chapterId,
      { isCompleted: row.isCompleted, quizScore: row.quizScore }
    ])
  );

  const chaptersWithAccess = courseChapters.map((chapter) => {
    const canRead = canReadChapter({
      user,
      courseCreatorId: course.creatorId,
      isFreePreview: chapter.isFreePreview,
      hasActiveEnrollment
    });

    const progress = progressMap.get(chapter.id);

    return {
      id: chapter.id,
      position: chapter.position,
      title: chapter.title,
      slug: chapter.slug,
      isFreePreview: chapter.isFreePreview,
      indexStatus: chapter.indexStatus,
      chunkCount: chapter.chunkCount,
      hasPdf: Boolean(chapter.pdfKey),
      canRead,
      isCompleted: progress?.isCompleted ?? false,
      quizScore: progress?.quizScore ?? null,
      contentMd: canRead ? chapter.contentMd : null,
      updatedAt: chapter.updatedAt
    };
  });

  const completedCount = chaptersWithAccess.filter((item) => item.isCompleted).length;
  const labItems = labs.map((lab) => ({
    id: lab.id,
    courseId: lab.courseId,
    chapterId: lab.chapterId,
    position: lab.position,
    title: lab.title,
    slug: lab.slug,
    summary: lab.summary,
    instructionsMd: effectiveEnrollment ? lab.instructionsMd : null,
    starterRepoUrl: effectiveEnrollment ? lab.starterRepoUrl : null,
    deliverableChecklist: lab.deliverableChecklist,
    estimatedMinutes: lab.estimatedMinutes,
    submission: effectiveEnrollment ? (labSubMap.get(lab.id) ?? null) : null
  }));
  const passedLabsCount = labItems.filter((item) => item.submission?.status === 'PASSED').length;
  const submittedLabsCount = labItems.filter(
    (item) => item.submission?.status === 'SUBMITTED'
  ).length;
  const needsRevisionLabsCount = labItems.filter(
    (item) => item.submission?.status === 'NEEDS_REVISION'
  ).length;
  const totalChaptersCount = chaptersWithAccess.length;
  const totalLabsCount = labItems.length;
  const chaptersComplete = totalChaptersCount > 0 && completedCount >= totalChaptersCount;
  const labsComplete = passedLabsCount >= totalLabsCount;
  const certificateEligible = effectiveEnrollment && chaptersComplete && labsComplete;

  let certificateIneligibleReason: string | null = null;
  if (!effectiveEnrollment) {
    certificateIneligibleReason = 'Enroll in this playbook to earn a certificate.';
  } else if (!chaptersComplete && !labsComplete) {
    certificateIneligibleReason = `Complete all ${totalChaptersCount} chapters (${completedCount}/${totalChaptersCount}) and pass creator review on all ${totalLabsCount} lab(s) (${passedLabsCount}/${totalLabsCount}).`;
  } else if (!chaptersComplete) {
    certificateIneligibleReason = `Complete all ${totalChaptersCount} chapters (${completedCount}/${totalChaptersCount}).`;
  } else if (!labsComplete) {
    certificateIneligibleReason = `Pass creator review on all ${totalLabsCount} hands-on lab(s) (${passedLabsCount}/${totalLabsCount} verified).`;
  }

  return c.json({
    course: {
      id: course.id,
      slug: course.slug,
      title: course.title,
      summary: course.summary,
      category: course.category,
      level: course.level,
      priceIdr: course.priceIdr,
      creatorId: course.creatorId
    },
    hasActiveEnrollment: effectiveEnrollment,
    viewerPlan: {
      planTier: viewerPlanTier,
      planName: viewerPlan.name,
      entitlements: viewerPlan.entitlements
    },
    certificate: existingCertRows[0] ?? null,
    certificateEligibility: {
      eligible: certificateEligible,
      reason: certificateIneligibleReason,
      completedChapters: completedCount,
      totalChapters: totalChaptersCount,
      passedLabs: passedLabsCount,
      totalLabs: totalLabsCount
    },
    labs: labItems,
    labProgress: {
      totalCount: totalLabsCount,
      passedCount: passedLabsCount,
      submittedCount: submittedLabsCount,
      needsRevisionCount: needsRevisionLabsCount
    },
    progress: {
      completedCount,
      totalCount: totalChaptersCount,
      percent:
        totalChaptersCount === 0
          ? 0
          : Math.round((completedCount / totalChaptersCount) * 100)
    },
    chapters: chaptersWithAccess
  });
});

learnRoutes.put('/:courseSlug/chapters/:chapterId/progress', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const courseSlug = c.req.param('courseSlug');
  const chapterId = parseUuidParam(c.req.param('chapterId'), 'chapterId');
  const body = await parseJsonBody(c, updateChapterProgressSchema);

  const courseRows = await db
    .select({ id: courses.id, creatorId: courses.creatorId })
    .from(courses)
    .where(eq(courses.slug, courseSlug))
    .limit(1);

  const course = courseRows[0];
  if (!course) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const chapterRows = await db
    .select({ id: chapters.id, isFreePreview: chapters.isFreePreview })
    .from(chapters)
    .where(and(eq(chapters.id, chapterId), eq(chapters.courseId, course.id)))
    .limit(1);

  const chapter = chapterRows[0];
  if (!chapter) {
    throw new AppError('NOT_FOUND', 404, 'Chapter not found');
  }

  const hasActiveEnrollment = await hasActiveEnrollmentCached(user.id, course.id);

  const allowed = canReadChapter({
    user,
    courseCreatorId: course.creatorId,
    isFreePreview: chapter.isFreePreview,
    hasActiveEnrollment
  });

  if (!allowed) {
    throw new AppError('FORBIDDEN', 403, 'Active enrollment is required to update progress');
  }

  const existing = await db
    .select()
    .from(chapterProgress)
    .where(and(eq(chapterProgress.userId, user.id), eq(chapterProgress.chapterId, chapter.id)))
    .limit(1);

  const current = existing[0];
  const nextCompleted = body.isCompleted ?? current?.isCompleted ?? false;
  const nextQuizScore =
    body.quizScore !== undefined ? body.quizScore : (current?.quizScore ?? null);

  const upserted = await db
    .insert(chapterProgress)
    .values({
      userId: user.id,
      chapterId: chapter.id,
      isCompleted: nextCompleted,
      quizScore: nextQuizScore,
      updatedAt: new Date()
    })
    .onConflictDoUpdate({
      target: [chapterProgress.userId, chapterProgress.chapterId],
      set: {
        isCompleted: nextCompleted,
        quizScore: nextQuizScore,
        updatedAt: new Date()
      }
    })
    .returning();

  return c.json({ progress: upserted[0] });
});

learnRoutes.get('/:courseSlug/chapters/:chapterId/pdf-url', async (c) => {
  const courseSlug = c.req.param('courseSlug');
  const chapterId = parseUuidParam(c.req.param('chapterId'), 'chapterId');
  const user = c.get('user');

  const courseRows = await db
    .select({ id: courses.id, creatorId: courses.creatorId })
    .from(courses)
    .where(eq(courses.slug, courseSlug))
    .limit(1);

  const course = courseRows[0];
  if (!course) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const chapterRows = await db
    .select({
      id: chapters.id,
      pdfKey: chapters.pdfKey,
      isFreePreview: chapters.isFreePreview
    })
    .from(chapters)
    .where(and(eq(chapters.id, chapterId), eq(chapters.courseId, course.id)))
    .limit(1);

  const chapter = chapterRows[0];
  if (!chapter || !chapter.pdfKey) {
    throw new AppError('NOT_FOUND', 404, 'Chapter PDF not found');
  }

  const hasActiveEnrollment = user
    ? await hasActiveEnrollmentCached(user.id, course.id)
    : false;

  const allowed = canReadChapter({
    user,
    courseCreatorId: course.creatorId,
    isFreePreview: chapter.isFreePreview,
    hasActiveEnrollment
  });

  if (!allowed) {
    throw new AppError('FORBIDDEN', 403, 'Active enrollment is required to download this PDF');
  }

  const downloadUrl = await createChapterPdfDownloadUrl(chapter.pdfKey);
  return c.json({ downloadUrl });
});