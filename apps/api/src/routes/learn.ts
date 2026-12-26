import {
  certificates,
  chapterDiscussions,
  chapterNotes,
  chapterProgress,
  chapters,
  courseLabs,
  courses,
  enrollments,
  labSubmissions,
  users
} from '@tool-school/db';
import {
  AppError,
  canReadChapter,
  createChapterDiscussionSchema,
  pinChapterDiscussionSchema,
  updateChapterDiscussionSchema,
  updateChapterProgressSchema,
  upsertChapterNoteSchema,
  type SessionUser
} from '@tool-school/shared';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../lib/db';
import { hasActiveEnrollmentCached } from '../lib/enrollment-cache';
import { rootLogger } from '../lib/logger';
import { getApiPlanDefinition } from '../lib/plans';
import { createChapterPdfDownloadUrl } from '../lib/s3';
import { parseJsonBody, parseUuidParam } from '../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../middleware/auth';
import type { AppBindings } from '../types';

export const learnRoutes = new Hono<AppBindings>();

function isMissingRelationError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const directCode = (error as { code?: unknown }).code;
  if (directCode === '42P01') {
    return true;
  }
  const cause = (error as { cause?: unknown }).cause;
  if (cause && typeof cause === 'object' && (cause as { code?: unknown }).code === '42P01') {
    return true;
  }
  return false;
}

async function resolveCourseAndChapterAccess(params: {
  courseSlug: string;
  chapterId: string;
  user: SessionUser | null;
}) {
  const courseRows = await db
    .select({
      id: courses.id,
      creatorId: courses.creatorId,
      status: courses.status
    })
    .from(courses)
    .where(eq(courses.slug, params.courseSlug))
    .limit(1);

  const course = courseRows[0];
  if (!course) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const isOwnerOrAdmin = Boolean(
    params.user && (params.user.role === 'ADMIN' || params.user.id === course.creatorId)
  );
  if (course.status !== 'PUBLISHED' && !isOwnerOrAdmin) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const chapterRows = await db
    .select({
      id: chapters.id,
      pdfKey: chapters.pdfKey,
      isFreePreview: chapters.isFreePreview
    })
    .from(chapters)
    .where(and(eq(chapters.id, params.chapterId), eq(chapters.courseId, course.id)))
    .limit(1);

  const chapter = chapterRows[0];
  if (!chapter) {
    throw new AppError('NOT_FOUND', 404, 'Chapter not found');
  }

  const hasActiveEnrollment =
    params.user && !isOwnerOrAdmin
      ? await hasActiveEnrollmentCached(params.user.id, course.id)
      : isOwnerOrAdmin;

  const canRead = canReadChapter({
    user: params.user,
    courseCreatorId: course.creatorId,
    isFreePreview: chapter.isFreePreview,
    hasActiveEnrollment
  });

  return {
    course,
    chapter,
    isOwnerOrAdmin,
    hasActiveEnrollment,
    canRead
  };
}

learnRoutes.get('/mastery', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);

  const activeEnrollments = await db
    .select({
      courseId: courses.id,
      courseSlug: courses.slug,
      courseTitle: courses.title
    })
    .from(enrollments)
    .innerJoin(courses, eq(enrollments.courseId, courses.id))
    .where(and(eq(enrollments.userId, user.id), eq(enrollments.status, 'ACTIVE')));

  if (activeEnrollments.length === 0) {
    return c.json({ courses: [], reviewQueue: [] });
  }

  const courseIds = activeEnrollments.map((e) => e.courseId);
  const [allChapters, progressRows] = await Promise.all([
    db
      .select({
        id: chapters.id,
        courseId: chapters.courseId,
        position: chapters.position,
        slug: chapters.slug,
        title: chapters.title
      })
      .from(chapters)
      .where(inArray(chapters.courseId, courseIds))
      .orderBy(asc(chapters.position)),
    db
      .select({
        chapterId: chapterProgress.chapterId,
        isCompleted: chapterProgress.isCompleted,
        quizScore: chapterProgress.quizScore,
        updatedAt: chapterProgress.updatedAt
      })
      .from(chapterProgress)
      .innerJoin(chapters, eq(chapterProgress.chapterId, chapters.id))
      .where(
        and(eq(chapterProgress.userId, user.id), inArray(chapters.courseId, courseIds))
      )
  ]);

  const progressByChapter = new Map(progressRows.map((row) => [row.chapterId, row]));
  const courseMetaMap = new Map(activeEnrollments.map((e) => [e.courseId, e]));
  const staleCutoffMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

  const reviewQueue: Array<{
    courseSlug: string;
    courseTitle: string;
    chapterId: string;
    chapterSlug: string;
    chapterTitle: string;
    chapterPosition: number;
    quizScore: number | null;
    reason: 'LOW_QUIZ_SCORE' | 'SPACED_REPETITION_DUE';
    priority: number;
  }> = [];

  const chaptersByCourse = new Map<string, typeof allChapters>();
  for (const ch of allChapters) {
    const list = chaptersByCourse.get(ch.courseId) ?? [];
    list.push(ch);
    chaptersByCourse.set(ch.courseId, list);
  }

  const courseSummaries = activeEnrollments.map((enrollment) => {
    const chList = chaptersByCourse.get(enrollment.courseId) ?? [];
    let completedCount = 0;
    const quizScores: number[] = [];

    for (const ch of chList) {
      const prog = progressByChapter.get(ch.id);
      if (prog?.isCompleted) {
        completedCount += 1;
      }
      if (typeof prog?.quizScore === 'number') {
        quizScores.push(prog.quizScore);
        if (prog.quizScore < 80) {
          reviewQueue.push({
            courseSlug: enrollment.courseSlug,
            courseTitle: enrollment.courseTitle,
            chapterId: ch.id,
            chapterSlug: ch.slug,
            chapterTitle: ch.title,
            chapterPosition: ch.position,
            quizScore: prog.quizScore,
            reason: 'LOW_QUIZ_SCORE',
            priority: 100 - prog.quizScore
          });
        } else if (new Date(prog.updatedAt).getTime() <= staleCutoffMs) {
          reviewQueue.push({
            courseSlug: enrollment.courseSlug,
            courseTitle: enrollment.courseTitle,
            chapterId: ch.id,
            chapterSlug: ch.slug,
            chapterTitle: ch.title,
            chapterPosition: ch.position,
            quizScore: prog.quizScore,
            reason: 'SPACED_REPETITION_DUE',
            priority: 20
          });
        }
      } else if (prog?.isCompleted && new Date(prog.updatedAt).getTime() <= staleCutoffMs) {
        const meta = courseMetaMap.get(ch.courseId);
        if (meta) {
          reviewQueue.push({
            courseSlug: meta.courseSlug,
            courseTitle: meta.courseTitle,
            chapterId: ch.id,
            chapterSlug: ch.slug,
            chapterTitle: ch.title,
            chapterPosition: ch.position,
            quizScore: null,
            reason: 'SPACED_REPETITION_DUE',
            priority: 15
          });
        }
      }
    }

    const avgQuizScore =
      quizScores.length > 0
        ? Math.round(quizScores.reduce((a, b) => a + b, 0) / quizScores.length)
        : null;
    const completionPercent =
      chList.length > 0 ? Math.round((completedCount / chList.length) * 100) : 0;
    const masteryScore =
      avgQuizScore !== null
        ? Math.round(completionPercent * 0.6 + avgQuizScore * 0.4)
        : completionPercent;

    return {
      courseId: enrollment.courseId,
      courseSlug: enrollment.courseSlug,
      courseTitle: enrollment.courseTitle,
      completedChapters: completedCount,
      totalChapters: chList.length,
      averageQuizScore: avgQuizScore,
      masteryScore
    };
  });

  reviewQueue.sort((a, b) => b.priority - a.priority);

  return c.json({
    courses: courseSummaries,
    reviewQueue: reviewQueue.slice(0, 6)
  });
});

learnRoutes.get('/bookmarks', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);

  try {
    const rows = await db
      .select({
        id: chapterNotes.id,
        courseId: courses.id,
        courseSlug: courses.slug,
        courseTitle: courses.title,
        chapterId: chapters.id,
        chapterSlug: chapters.slug,
        chapterTitle: chapters.title,
        chapterPosition: chapters.position,
        isBookmarked: chapterNotes.isBookmarked,
        contentMd: chapterNotes.contentMd,
        updatedAt: chapterNotes.updatedAt
      })
      .from(chapterNotes)
      .innerJoin(chapters, eq(chapterNotes.chapterId, chapters.id))
      .innerJoin(courses, eq(chapterNotes.courseId, courses.id))
      .where(
        and(
          eq(chapterNotes.userId, user.id),
          or(
            eq(chapterNotes.isBookmarked, true),
            sql`length(trim(${chapterNotes.contentMd})) > 0`
          )
        )
      )
      .orderBy(desc(chapterNotes.isBookmarked), desc(chapterNotes.updatedAt))
      .limit(50);

    return c.json({ items: rows });
  } catch (error) {
    if (isMissingRelationError(error)) {
      rootLogger.warn(
        { userId: user.id },
        'chapter_notes table missing; run pnpm db:migrate to enable study notes and bookmarks'
      );
      return c.json({ items: [] });
    }
    throw error;
  }
});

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

  const [
    courseChapters,
    hasActiveEnrollment,
    freshUserRows,
    labs,
    existingCertRows,
    labSubRows,
    progressRows,
    noteRows
  ] = await Promise.all([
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
      : Promise.resolve([]),
    user
      ? db
          .select({ submission: labSubmissions })
          .from(labSubmissions)
          .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
          .where(
            and(eq(labSubmissions.userId, user.id), eq(courseLabs.courseId, course.id))
          )
      : Promise.resolve([]),
    user
      ? db
          .select({
            chapterId: chapterProgress.chapterId,
            isCompleted: chapterProgress.isCompleted,
            quizScore: chapterProgress.quizScore
          })
          .from(chapterProgress)
          .innerJoin(chapters, eq(chapterProgress.chapterId, chapters.id))
          .where(and(eq(chapterProgress.userId, user.id), eq(chapters.courseId, course.id)))
      : Promise.resolve([]),
    user
      ? db
          .select({
            chapterId: chapterNotes.chapterId,
            contentMd: chapterNotes.contentMd,
            isBookmarked: chapterNotes.isBookmarked
          })
          .from(chapterNotes)
          .where(and(eq(chapterNotes.userId, user.id), eq(chapterNotes.courseId, course.id)))
          .catch((error: unknown) => {
            if (isMissingRelationError(error)) {
              rootLogger.warn(
                { courseId: course.id, userId: user.id },
                'chapter_notes table missing; falling back to empty notes until pnpm db:migrate is run'
              );
              return [];
            }
            throw error;
          })
      : Promise.resolve([])
  ]);

  const effectiveEnrollment = hasActiveEnrollment || isOwnerOrAdmin;
  const labSubMap = new Map(
    (effectiveEnrollment ? labSubRows : []).map((item) => [
      item.submission.labId,
      item.submission
    ])
  );

  const viewerPlanTier = freshUserRows[0]?.planTier ?? user?.planTier ?? 'FREE';
  const viewerPlan = getApiPlanDefinition(viewerPlanTier);

  const progressMap = new Map(
    progressRows.map((row) => [
      row.chapterId,
      { isCompleted: row.isCompleted, quizScore: row.quizScore }
    ])
  );
  const noteMap = new Map(
    noteRows.map((row) => [
      row.chapterId,
      { contentMd: row.contentMd, isBookmarked: row.isBookmarked }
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
    const note = noteMap.get(chapter.id);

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
      isBookmarked: note?.isBookmarked ?? false,
      noteMd: canRead ? (note?.contentMd ?? '') : '',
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

  const { chapter, canRead } = await resolveCourseAndChapterAccess({
    courseSlug,
    chapterId,
    user
  });

  if (!canRead) {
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

learnRoutes.put('/:courseSlug/chapters/:chapterId/note', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const courseSlug = c.req.param('courseSlug');
  const chapterId = parseUuidParam(c.req.param('chapterId'), 'chapterId');
  const body = await parseJsonBody(c, upsertChapterNoteSchema);

  const { course, chapter, canRead } = await resolveCourseAndChapterAccess({
    courseSlug,
    chapterId,
    user
  });

  if (!canRead) {
    throw new AppError('FORBIDDEN', 403, 'Active enrollment is required to save chapter notes');
  }

  try {
    const existing = await db
      .select()
      .from(chapterNotes)
      .where(and(eq(chapterNotes.userId, user.id), eq(chapterNotes.chapterId, chapter.id)))
      .limit(1);

    const current = existing[0];
    const nextContentMd = body.contentMd !== undefined ? body.contentMd : (current?.contentMd ?? '');
    const nextBookmarked =
      body.isBookmarked !== undefined ? body.isBookmarked : (current?.isBookmarked ?? false);
    const now = new Date();

    const upserted = await db
      .insert(chapterNotes)
      .values({
        userId: user.id,
        courseId: course.id,
        chapterId: chapter.id,
        contentMd: nextContentMd,
        isBookmarked: nextBookmarked,
        updatedAt: now
      })
      .onConflictDoUpdate({
        target: [chapterNotes.userId, chapterNotes.chapterId],
        set: {
          contentMd: nextContentMd,
          isBookmarked: nextBookmarked,
          updatedAt: now
        }
      })
      .returning();

    return c.json({ note: upserted[0] });
  } catch (error) {
    if (isMissingRelationError(error)) {
      throw new AppError(
        'INTERNAL_ERROR',
        503,
        'Study notes require database migration 0007. Run pnpm db:migrate and try again.'
      );
    }
    throw error;
  }
});

learnRoutes.get('/:courseSlug/chapters/:chapterId/pdf-url', async (c) => {
  const courseSlug = c.req.param('courseSlug');
  const chapterId = parseUuidParam(c.req.param('chapterId'), 'chapterId');
  const user = c.get('user');

  const { chapter, canRead } = await resolveCourseAndChapterAccess({
    courseSlug,
    chapterId,
    user
  });

  if (!chapter.pdfKey) {
    throw new AppError('NOT_FOUND', 404, 'Chapter PDF not found');
  }

  if (!canRead) {
    throw new AppError('FORBIDDEN', 403, 'Active enrollment is required to download this PDF');
  }

  const downloadUrl = await createChapterPdfDownloadUrl(chapter.pdfKey);
  return c.json({ downloadUrl });
});

learnRoutes.get('/:courseSlug/chapters/:chapterId/discussions', async (c) => {
  const user = c.get('user');
  const courseSlug = c.req.param('courseSlug');
  const chapterId = parseUuidParam(c.req.param('chapterId'), 'chapterId');

  const { course, chapter, isOwnerOrAdmin, hasActiveEnrollment, canRead } =
    await resolveCourseAndChapterAccess({
      courseSlug,
      chapterId,
      user
    });

  if (!canRead) {
    throw new AppError('FORBIDDEN', 403, 'Enroll to view chapter discussions');
  }

  const rows = await db
    .select({
      id: chapterDiscussions.id,
      parentId: chapterDiscussions.parentId,
      body: chapterDiscussions.body,
      isPinned: chapterDiscussions.isPinned,
      isCreatorAnswer: chapterDiscussions.isCreatorAnswer,
      createdAt: chapterDiscussions.createdAt,
      updatedAt: chapterDiscussions.updatedAt,
      userId: chapterDiscussions.userId,
      authorName: users.name,
      authorRole: users.role
    })
    .from(chapterDiscussions)
    .innerJoin(users, eq(chapterDiscussions.userId, users.id))
    .where(
      and(
        eq(chapterDiscussions.courseId, course.id),
        eq(chapterDiscussions.chapterId, chapter.id)
      )
    )
    .orderBy(desc(chapterDiscussions.isPinned), asc(chapterDiscussions.createdAt))
    .limit(150);

  return c.json({
    canPost: Boolean(user && (isOwnerOrAdmin || hasActiveEnrollment)),
    canModerate: isOwnerOrAdmin,
    items: rows.map((row) => ({
      id: row.id,
      parentId: row.parentId,
      body: row.body,
      isPinned: row.isPinned,
      isCreatorAnswer: row.isCreatorAnswer,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      authorName: row.authorName,
      authorRole: row.authorRole,
      isMine: Boolean(user && user.id === row.userId)
    }))
  });
});

learnRoutes.post('/:courseSlug/chapters/:chapterId/discussions', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const courseSlug = c.req.param('courseSlug');
  const chapterId = parseUuidParam(c.req.param('chapterId'), 'chapterId');
  const body = await parseJsonBody(c, createChapterDiscussionSchema);

  const { course, isOwnerOrAdmin, hasActiveEnrollment } =
    await resolveCourseAndChapterAccess({
      courseSlug,
      chapterId,
      user
    });

  if (!isOwnerOrAdmin && !hasActiveEnrollment) {
    throw new AppError('FORBIDDEN', 403, 'Active enrollment is required to post in chapter Q&A');
  }

  if (body.parentId) {
    const parentRows = await db
      .select({ id: chapterDiscussions.id, parentId: chapterDiscussions.parentId })
      .from(chapterDiscussions)
      .where(
        and(
          eq(chapterDiscussions.id, body.parentId),
          eq(chapterDiscussions.chapterId, chapterId)
        )
      )
      .limit(1);

    if (!parentRows[0]) {
      throw new AppError('NOT_FOUND', 404, 'Parent question not found');
    }
    if (parentRows[0].parentId) {
      throw new AppError('VALIDATION_ERROR', 400, 'Replies can only be nested one level deep');
    }
  }

  const inserted = await db
    .insert(chapterDiscussions)
    .values({
      courseId: course.id,
      chapterId,
      userId: user.id,
      parentId: body.parentId ?? null,
      body: body.body,
      isCreatorAnswer: isOwnerOrAdmin
    })
    .returning();

  const created = inserted[0];
  return c.json(
    {
      discussion: {
        id: created!.id,
        parentId: created!.parentId,
        body: created!.body,
        isPinned: created!.isPinned,
        isCreatorAnswer: created!.isCreatorAnswer,
        createdAt: created!.createdAt,
        updatedAt: created!.updatedAt,
        authorName: user.name,
        authorRole: user.role,
        isMine: true
      }
    },
    201
  );
});

learnRoutes.patch('/discussions/:discussionId', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const discussionId = parseUuidParam(c.req.param('discussionId'), 'discussionId');
  const body = await parseJsonBody(c, updateChapterDiscussionSchema);

  const rows = await db
    .select({
      id: chapterDiscussions.id,
      userId: chapterDiscussions.userId
    })
    .from(chapterDiscussions)
    .where(eq(chapterDiscussions.id, discussionId))
    .limit(1);

  const target = rows[0];
  if (!target) {
    throw new AppError('NOT_FOUND', 404, 'Discussion post not found');
  }

  if (target.userId !== user.id) {
    throw new AppError('FORBIDDEN', 403, 'You can only edit your own discussion posts');
  }

  const now = new Date();
  const updated = await db
    .update(chapterDiscussions)
    .set({ body: body.body, updatedAt: now })
    .where(eq(chapterDiscussions.id, discussionId))
    .returning({
      id: chapterDiscussions.id,
      body: chapterDiscussions.body,
      updatedAt: chapterDiscussions.updatedAt
    });

  return c.json({ discussion: updated[0] });
});

learnRoutes.patch('/discussions/:discussionId/pin', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const discussionId = parseUuidParam(c.req.param('discussionId'), 'discussionId');
  const body = await parseJsonBody(c, pinChapterDiscussionSchema);

  const rows = await db
    .select({
      id: chapterDiscussions.id,
      creatorId: courses.creatorId
    })
    .from(chapterDiscussions)
    .innerJoin(courses, eq(chapterDiscussions.courseId, courses.id))
    .where(eq(chapterDiscussions.id, discussionId))
    .limit(1);

  const target = rows[0];
  if (!target) {
    throw new AppError('NOT_FOUND', 404, 'Discussion post not found');
  }

  if (user.role !== 'ADMIN' && user.id !== target.creatorId) {
    throw new AppError('FORBIDDEN', 403, 'Only course creators or admins can pin answers');
  }

  const updated = await db
    .update(chapterDiscussions)
    .set({ isPinned: body.isPinned, updatedAt: new Date() })
    .where(eq(chapterDiscussions.id, discussionId))
    .returning({ id: chapterDiscussions.id, isPinned: chapterDiscussions.isPinned });

  return c.json({ discussion: updated[0] });
});

learnRoutes.delete('/discussions/:discussionId', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const discussionId = parseUuidParam(c.req.param('discussionId'), 'discussionId');

  const rows = await db
    .select({
      id: chapterDiscussions.id,
      userId: chapterDiscussions.userId,
      creatorId: courses.creatorId
    })
    .from(chapterDiscussions)
    .innerJoin(courses, eq(chapterDiscussions.courseId, courses.id))
    .where(eq(chapterDiscussions.id, discussionId))
    .limit(1);

  const target = rows[0];
  if (!target) {
    throw new AppError('NOT_FOUND', 404, 'Discussion post not found');
  }

  const canDelete =
    user.role === 'ADMIN' || user.id === target.userId || user.id === target.creatorId;
  if (!canDelete) {
    throw new AppError('FORBIDDEN', 403, 'You cannot delete this post');
  }

  await db.transaction(async (tx) => {
    await tx
      .delete(chapterDiscussions)
      .where(eq(chapterDiscussions.parentId, discussionId));
    await tx.delete(chapterDiscussions).where(eq(chapterDiscussions.id, discussionId));
  });

  return c.json({ deleted: true });
});
