import { chapterProgress, chapters, type Database } from '@tool-school/db';
import { tool } from 'ai';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';

export interface StudentProgressReport {
  courseId: string;
  completedCount: number;
  totalCount: number;
  completionPercent: number;
  nextRecommendedChapter: {
    position: number;
    title: string;
    slug: string;
  } | null;
  weakQuizChapters: Array<{
    position: number;
    title: string;
    quizScore: number;
  }>;
  chapters: Array<{
    position: number;
    title: string;
    isCompleted: boolean;
    quizScore: number | null;
  }>;
}

export async function queryStudentProgress(
  db: Database,
  userId: string,
  courseId: string
): Promise<StudentProgressReport> {
  const [courseChapters, progressRows] = await Promise.all([
    db
      .select({
        id: chapters.id,
        position: chapters.position,
        title: chapters.title,
        slug: chapters.slug
      })
      .from(chapters)
      .where(eq(chapters.courseId, courseId))
      .orderBy(asc(chapters.position)),
    db
      .select({
        chapterId: chapterProgress.chapterId,
        isCompleted: chapterProgress.isCompleted,
        quizScore: chapterProgress.quizScore
      })
      .from(chapterProgress)
      .innerJoin(chapters, eq(chapterProgress.chapterId, chapters.id))
      .where(and(eq(chapterProgress.userId, userId), eq(chapters.courseId, courseId)))
  ]);

  const progressMap = new Map(
    progressRows.map((row) => [
      row.chapterId,
      { isCompleted: row.isCompleted, quizScore: row.quizScore }
    ])
  );

  const chapterSummaries = courseChapters.map((chapter) => {
    const record = progressMap.get(chapter.id);
    return {
      position: chapter.position,
      title: chapter.title,
      slug: chapter.slug,
      isCompleted: record?.isCompleted ?? false,
      quizScore: record?.quizScore ?? null
    };
  });

  const completedCount = chapterSummaries.filter((item) => item.isCompleted).length;
  const totalCount = chapterSummaries.length;
  const nextChapter = chapterSummaries.find((item) => !item.isCompleted) ?? null;
  const weakQuizChapters = chapterSummaries
    .filter((item) => item.quizScore !== null && item.quizScore < 80)
    .map((item) => ({
      position: item.position,
      title: item.title,
      quizScore: item.quizScore ?? 0
    }));

  return {
    courseId,
    completedCount,
    totalCount,
    completionPercent: totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100),
    nextRecommendedChapter: nextChapter
      ? {
          position: nextChapter.position,
          title: nextChapter.title,
          slug: nextChapter.slug
        }
      : null,
    weakQuizChapters,
    chapters: chapterSummaries.map((item) => ({
      position: item.position,
      title: item.title,
      isCompleted: item.isCompleted,
      quizScore: item.quizScore
    }))
  };
}

export async function queryChapterOutline(db: Database, courseId: string) {
  const rows = await db
    .select({
      position: chapters.position,
      title: chapters.title,
      slug: chapters.slug,
      isFreePreview: chapters.isFreePreview,
      indexStatus: chapters.indexStatus,
      chunkCount: chapters.chunkCount
    })
    .from(chapters)
    .where(eq(chapters.courseId, courseId))
    .orderBy(asc(chapters.position));

  return {
    courseId,
    chapterCount: rows.length,
    outline: rows
  };
}

export function createCourseTutorTools(params: {
  db: Database;
  userId: string;
  courseId: string;
}) {
  return {
    getStudentProgress: tool({
      description:
        'Fetch the authenticated student completion status, quiz scores, weak chapters, and recommended next chapter for this course.',
      parameters: z.object({}),
      execute: async () =>
        queryStudentProgress(params.db, params.userId, params.courseId)
    }),
    getChapterOutline: tool({
      description:
        'Fetch the ordered chapter outline and indexing status of the current course.',
      parameters: z.object({}),
      execute: async () => queryChapterOutline(params.db, params.courseId)
    })
  };
}