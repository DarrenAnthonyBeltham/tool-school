import {
  chunkChapterContent,
  extractPdfPages,
  generateEmbeddings
} from '@tool-school/ai';
import { chapterChunks, chapters, courseLabs, courses } from '@tool-school/db';
import { and, asc, eq, isNull, or } from 'drizzle-orm';
import { env } from '../env';
import { db } from './db';
import { invalidateCourseRagCache } from './redis';
import { triggerWebRevalidation } from './revalidate';
import { downloadObjectBuffer, isValidPdfBuffer } from './s3';

export interface IndexChapterResult {
  indexed: boolean;
  skipped: boolean;
  chunkCount: number;
  embeddedCount: number;
  reusedCount: number;
  courseSlug: string | null;
}

export async function indexChapterById(params: {
  chapterId: string;
  courseId?: string;
  courseSlug?: string;
  force?: boolean;
}): Promise<IndexChapterResult> {
  const chapterRows = await db
    .select({
      id: chapters.id,
      courseId: chapters.courseId,
      position: chapters.position,
      title: chapters.title,
      contentMd: chapters.contentMd,
      pdfKey: chapters.pdfKey,
      indexStatus: chapters.indexStatus
    })
    .from(chapters)
    .where(eq(chapters.id, params.chapterId))
    .limit(1);

  const chapter = chapterRows[0];
  if (!chapter) {
    return {
      indexed: false,
      skipped: false,
      chunkCount: 0,
      embeddedCount: 0,
      reusedCount: 0,
      courseSlug: null
    };
  }

  let pdfPages: Array<{ pageNumber: number; text: string }> = [];
  if (chapter.pdfKey) {
    const pdfBuffer = await downloadObjectBuffer(chapter.pdfKey);
    if (!isValidPdfBuffer(pdfBuffer)) {
      throw new Error(`Uploaded object ${chapter.pdfKey} is not a valid PDF document`);
    }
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

  const existingRows = await db
    .select({
      chunkIndex: chapterChunks.chunkIndex,
      contentHash: chapterChunks.contentHash,
      embedding: chapterChunks.embedding
    })
    .from(chapterChunks)
    .where(eq(chapterChunks.chapterId, chapter.id));

  const existingHashByIndex = new Map<number, string | null>();
  const existingEmbeddingByHash = new Map<string, number[]>();
  for (const row of existingRows) {
    existingHashByIndex.set(row.chunkIndex, row.contentHash);
    if (row.contentHash && !existingEmbeddingByHash.has(row.contentHash)) {
      existingEmbeddingByHash.set(row.contentHash, row.embedding);
    }
  }

  const unchanged =
    !params.force &&
    chapter.indexStatus === 'READY' &&
    existingRows.length === chunks.length &&
    chunks.every(
      (chunk, idx) => existingHashByIndex.get(idx) === chunk.contentHash
    );

  let resolvedSlug = params.courseSlug ?? null;
  if (!resolvedSlug) {
    const courseRows = await db
      .select({ slug: courses.slug })
      .from(courses)
      .where(eq(courses.id, params.courseId ?? chapter.courseId))
      .limit(1);
    resolvedSlug = courseRows[0]?.slug ?? null;
  }

  if (unchanged) {
    return {
      indexed: true,
      skipped: true,
      chunkCount: chunks.length,
      embeddedCount: 0,
      reusedCount: chunks.length,
      courseSlug: resolvedSlug
    };
  }

  await db
    .update(chapters)
    .set({ indexStatus: 'INDEXING', updatedAt: new Date() })
    .where(eq(chapters.id, chapter.id));

  const resolvedEmbeddings: Array<number[] | null> = new Array(chunks.length).fill(null);
  const missingTexts: string[] = [];
  const missingIndices: number[] = [];
  let reusedCount = 0;

  for (let idx = 0; idx < chunks.length; idx += 1) {
    const chunk = chunks[idx];
    if (!chunk) {
      continue;
    }
    const cachedEmbedding = !params.force
      ? existingEmbeddingByHash.get(chunk.contentHash)
      : undefined;
    if (cachedEmbedding) {
      resolvedEmbeddings[idx] = cachedEmbedding;
      reusedCount += 1;
    } else {
      missingTexts.push(chunk.content);
      missingIndices.push(idx);
    }
  }

  if (missingTexts.length > 0) {
    const generated = await generateEmbeddings(missingTexts, {
      apiKey: env.OPENROUTER_API_KEY,
      model: env.OPENROUTER_EMBEDDING_MODEL,
      appUrl: env.NEXT_PUBLIC_APP_URL
    });
    for (let i = 0; i < missingIndices.length; i += 1) {
      const targetIdx = missingIndices[i];
      const vector = generated[i];
      if (targetIdx === undefined || !vector) {
        throw new Error(`Missing embedding vector at index ${targetIdx}`);
      }
      resolvedEmbeddings[targetIdx] = vector;
    }
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.delete(chapterChunks).where(eq(chapterChunks.chapterId, chapter.id));

    if (chunks.length > 0) {
      await tx.insert(chapterChunks).values(
        chunks.map((chunk, idx) => {
          const vector = resolvedEmbeddings[idx];
          if (!vector) {
            throw new Error(`Missing embedding vector at index ${idx}`);
          }
          return {
            courseId: chapter.courseId,
            chapterId: chapter.id,
            chunkIndex: chunk.chunkIndex,
            content: chunk.content,
            contentHash: chunk.contentHash,
            metadataJson: chunk.metadata,
            embedding: vector,
            updatedAt: now
          };
        })
      );
    }

    await tx
      .update(chapters)
      .set({
        indexStatus: 'READY',
        chunkCount: chunks.length,
        updatedAt: now
      })
      .where(eq(chapters.id, chapter.id));
  });

  await invalidateCourseRagCache(chapter.courseId);

  if (resolvedSlug) {
    await triggerWebRevalidation(['courses', `course:${resolvedSlug}`]);
  }

  return {
    indexed: true,
    skipped: false,
    chunkCount: chunks.length,
    embeddedCount: missingTexts.length,
    reusedCount,
    courseSlug: resolvedSlug
  };
}
