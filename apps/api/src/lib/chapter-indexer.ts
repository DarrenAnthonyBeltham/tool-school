import {
  chunkChapterContent,
  extractPdfPages,
  generateEmbeddings
} from '@tool-school/ai';
import { chapterChunks, chapters, courseLabs, courses } from '@tool-school/db';
import { and, asc, eq, isNull, or } from 'drizzle-orm';
import { env } from '../env';
import { db } from './db';
import { triggerWebRevalidation } from './revalidate';
import { downloadObjectBuffer } from './s3';

export interface IndexChapterResult {
  indexed: boolean;
  chunkCount: number;
  courseSlug: string | null;
}

export async function indexChapterById(params: {
  chapterId: string;
  courseId?: string;
  courseSlug?: string;
}): Promise<IndexChapterResult> {
  const chapterRows = await db
    .select({
      id: chapters.id,
      courseId: chapters.courseId,
      position: chapters.position,
      title: chapters.title,
      contentMd: chapters.contentMd,
      pdfKey: chapters.pdfKey
    })
    .from(chapters)
    .where(eq(chapters.id, params.chapterId))
    .limit(1);

  const chapter = chapterRows[0];
  if (!chapter) {
    return { indexed: false, chunkCount: 0, courseSlug: null };
  }

  await db
    .update(chapters)
    .set({ indexStatus: 'INDEXING', updatedAt: new Date() })
    .where(eq(chapters.id, chapter.id));

  let pdfPages: Array<{ pageNumber: number; text: string }> = [];
  if (chapter.pdfKey) {
    const pdfBuffer = await downloadObjectBuffer(chapter.pdfKey);
    pdfPages = await extractPdfPages(pdfBuffer);
  }

  const firstChapterRows = await db
    .select({ id: chapters.id })
    .from(chapters)
    .where(eq(chapters.courseId, chapter.courseId))
    .orderBy(asc(chapters.position))
    .limit(1);

  const isFirstChapter = firstChapterRows[0]?.id === chapter.id;

  const attachedLabs = await db
    .select({
      title: courseLabs.title,
      summary: courseLabs.summary,
      instructionsMd: courseLabs.instructionsMd,
      deliverableChecklist: courseLabs.deliverableChecklist,
      estimatedMinutes: courseLabs.estimatedMinutes
    })
    .from(courseLabs)
    .where(
      isFirstChapter
        ? and(
            eq(courseLabs.courseId, chapter.courseId),
            or(eq(courseLabs.chapterId, chapter.id), isNull(courseLabs.chapterId))
          )
        : and(eq(courseLabs.courseId, chapter.courseId), eq(courseLabs.chapterId, chapter.id))
    )
    .orderBy(asc(courseLabs.position));

  const labMarkdownSection = attachedLabs
    .map((lab) => {
      const checklistLines = lab.deliverableChecklist
        .map((item, idx) => `${idx + 1}. ${item}`)
        .join('\n');
      return [
        `## [Hands-On Lab] ${lab.title}`,
        `Estimated duration: ${lab.estimatedMinutes} minutes.`,
        lab.summary,
        '### Lab Instructions',
        lab.instructionsMd,
        '### Required Deliverables',
        checklistLines
      ].join('\n\n');
    })
    .join('\n\n');

  const combinedMarkdown = labMarkdownSection
    ? `${chapter.contentMd}\n\n${labMarkdownSection}`
    : chapter.contentMd;

  const chunks = chunkChapterContent({
    chapterTitle: chapter.title,
    markdown: combinedMarkdown,
    pdfPages
  });

  const embeddings = await generateEmbeddings(
    chunks.map((item) => item.content),
    {
      apiKey: env.OPENROUTER_API_KEY,
      model: env.OPENROUTER_EMBEDDING_MODEL,
      appUrl: env.NEXT_PUBLIC_APP_URL
    }
  );

  await db.transaction(async (tx) => {
    await tx.delete(chapterChunks).where(eq(chapterChunks.chapterId, chapter.id));

    if (chunks.length > 0) {
      await tx.insert(chapterChunks).values(
        chunks.map((chunk, idx) => {
          const vector = embeddings[idx];
          if (!vector) {
            throw new Error(`Missing embedding vector at index ${idx}`);
          }
          return {
            courseId: chapter.courseId,
            chapterId: chapter.id,
            chunkIndex: chunk.chunkIndex,
            content: chunk.content,
            metadataJson: chunk.metadata,
            embedding: vector
          };
        })
      );
    }

    await tx
      .update(chapters)
      .set({
        indexStatus: 'READY',
        chunkCount: chunks.length,
        updatedAt: new Date()
      })
      .where(eq(chapters.id, chapter.id));
  });

  let resolvedSlug = params.courseSlug ?? null;
  if (!resolvedSlug) {
    const courseRows = await db
      .select({ slug: courses.slug })
      .from(courses)
      .where(eq(courses.id, params.courseId ?? chapter.courseId))
      .limit(1);
    resolvedSlug = courseRows[0]?.slug ?? null;
  }

  if (resolvedSlug) {
    await triggerWebRevalidation(['courses', `course:${resolvedSlug}`]);
  }

  return {
    indexed: true,
    chunkCount: chunks.length,
    courseSlug: resolvedSlug
  };
}
