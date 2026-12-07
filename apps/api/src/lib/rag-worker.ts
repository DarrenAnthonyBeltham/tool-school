import {
  chunkChapterContent,
  extractPdfPages,
  generateEmbeddings
} from '@tool-school/ai';
import { chapterChunks, chapters, courses } from '@tool-school/db';
import { Worker, type Job } from 'bullmq';
import { eq } from 'drizzle-orm';
import { env } from '../env';
import { db } from './db';
import { rootLogger } from './logger';
import {
  bullMqConnection,
  INDEX_CHAPTER_QUEUE_NAME,
  type IndexChapterJobData
} from './queue';
import { triggerWebRevalidation } from './revalidate';
import { downloadObjectBuffer } from './s3';
import { captureApiException } from './sentry';

const workerLogger = rootLogger.child({ process: 'rag-worker' });

async function processIndexChapterJob(job: Job<IndexChapterJobData>): Promise<void> {
  const { courseId, chapterId, courseSlug } = job.data;
  const startedAt = Date.now();

  workerLogger.info(
    { jobId: job.id, courseId, chapterId, attempt: job.attemptsMade + 1 },
    'index_chapter_job_started'
  );

  const chapterRows = await db
    .select({
      id: chapters.id,
      courseId: chapters.courseId,
      title: chapters.title,
      contentMd: chapters.contentMd,
      pdfKey: chapters.pdfKey
    })
    .from(chapters)
    .where(eq(chapters.id, chapterId))
    .limit(1);

  const chapter = chapterRows[0];
  if (!chapter) {
    workerLogger.warn({ chapterId }, 'index_chapter_skipped_not_found');
    return;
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

  const chunks = chunkChapterContent({
    chapterTitle: chapter.title,
    markdown: chapter.contentMd,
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

  let resolvedSlug = courseSlug;
  if (!resolvedSlug) {
    const courseRows = await db
      .select({ slug: courses.slug })
      .from(courses)
      .where(eq(courses.id, courseId))
      .limit(1);
    resolvedSlug = courseRows[0]?.slug ?? '';
  }

  if (resolvedSlug) {
    await triggerWebRevalidation(['courses', `course:${resolvedSlug}`]);
  }

  workerLogger.info(
    {
      jobId: job.id,
      courseId,
      chapterId,
      chunkCount: chunks.length,
      durationMs: Date.now() - startedAt
    },
    'index_chapter_job_completed'
  );
}

export function createRagWorker(): Worker<IndexChapterJobData> {
  const worker = new Worker<IndexChapterJobData>(
    INDEX_CHAPTER_QUEUE_NAME,
    processIndexChapterJob,
    {
      connection: bullMqConnection,
      concurrency: 2
    }
  );

  worker.on('failed', async (job, error) => {
    workerLogger.error(
      {
        jobId: job?.id,
        chapterId: job?.data.chapterId,
        attemptsMade: job?.attemptsMade,
        err: error
      },
      'index_chapter_job_failed'
    );

    captureApiException(error, {
      jobId: job?.id,
      courseId: job?.data.courseId,
      chapterId: job?.data.chapterId,
      attemptsMade: job?.attemptsMade
    });

    if (!job) {
      return;
    }

    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade >= maxAttempts) {
      await db
        .update(chapters)
        .set({ indexStatus: 'FAILED', updatedAt: new Date() })
        .where(eq(chapters.id, job.data.chapterId));
    }
  });

  worker.on('ready', () => {
    workerLogger.info({ queue: INDEX_CHAPTER_QUEUE_NAME }, 'rag_worker_ready');
  });

  return worker;
}