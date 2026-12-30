import { chapters } from '@tool-school/db';
import {
  AppError,
  createChapterSchema,
  createPdfUploadUrlSchema,
  reorderChaptersSchema,
  updateChapterSchema
} from '@tool-school/shared';
import { and, asc, eq, inArray, max, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../../lib/db';
import { enqueueChapterIndexJob } from '../../lib/queue';
import { invalidateCourseRagCache } from '../../lib/redis';
import { triggerWebRevalidation } from '../../lib/revalidate';
import { createChapterPdfUploadUrl, deleteObjectBestEffort } from '../../lib/s3';
import { parseJsonBody, parseUuidParam } from '../../lib/validation';
import { getAuthenticatedUser } from '../../middleware/auth';
import type { AppBindings } from '../../types';
import { loadOwnedCourse } from './helpers';

export const studioChapterRoutes = new Hono<AppBindings>({ strict: false });

studioChapterRoutes.post('/courses/:courseRef/chapters', async (c) => {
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

studioChapterRoutes.patch('/courses/:courseRef/chapters/:chapterId', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);
  const chapterId = parseUuidParam(c.req.param('chapterId'), 'chapterId');

  const body = await parseJsonBody(c, updateChapterSchema);
  let previousPdfKey: string | null = null;
  if (body.pdfKey !== undefined) {
    const existingPdfRows = await db
      .select({ pdfKey: chapters.pdfKey })
      .from(chapters)
      .where(and(eq(chapters.id, chapterId), eq(chapters.courseId, course.id)))
      .limit(1);
    previousPdfKey = existingPdfRows[0]?.pdfKey ?? null;
  }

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

  if (previousPdfKey && previousPdfKey !== chapter.pdfKey) {
    void deleteObjectBestEffort(previousPdfKey);
  }

  await invalidateCourseRagCache(course.id);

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

studioChapterRoutes.post('/courses/:courseRef/chapters/:chapterId/reindex', async (c) => {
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

studioChapterRoutes.post('/courses/:courseRef/chapters/:chapterId/upload-url', async (c) => {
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

studioChapterRoutes.put('/courses/:courseRef/chapters/reorder', async (c) => {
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

  const caseFragments: SQL[] = [sql`(case`];
  for (const [index, chapterId] of body.chapterIds.entries()) {
    caseFragments.push(sql`when ${chapters.id} = ${chapterId}::uuid then ${index + 1}`);
  }
  caseFragments.push(sql`else ${chapters.position} end)`);
  const positionCaseExpr = sql.join(caseFragments, sql.raw(' '));

  await db
    .update(chapters)
    .set({
      position: positionCaseExpr,
      updatedAt: new Date()
    })
    .where(
      and(eq(chapters.courseId, course.id), inArray(chapters.id, body.chapterIds))
    );

  const reordered = await db
    .select()
    .from(chapters)
    .where(eq(chapters.courseId, course.id))
    .orderBy(asc(chapters.position));

  await invalidateCourseRagCache(course.id);
  void triggerWebRevalidation(['courses', `course:${course.slug}`]);

  return c.json({ chapters: reordered });
});

studioChapterRoutes.delete('/courses/:courseRef/chapters/:chapterId', async (c) => {
  const user = getAuthenticatedUser(c);
  const course = await loadOwnedCourse(c.req.param('courseRef'), user);
  const chapterId = parseUuidParam(c.req.param('chapterId'), 'chapterId');

  const deletedRows = await db
    .delete(chapters)
    .where(and(eq(chapters.id, chapterId), eq(chapters.courseId, course.id)))
    .returning({ id: chapters.id, pdfKey: chapters.pdfKey });

  if (!deletedRows[0]) {
    throw new AppError('NOT_FOUND', 404, 'Chapter not found');
  }

  if (deletedRows[0].pdfKey) {
    void deleteObjectBestEffort(deletedRows[0].pdfKey);
  }

  await invalidateCourseRagCache(course.id);
  void triggerWebRevalidation(['courses', `course:${course.slug}`]);

  return c.json({ deletedChapterId: chapterId });
});
