import { chapters } from '@tool-school/db';
import { Worker, type Job } from 'bullmq';
import { eq } from 'drizzle-orm';
import { indexChapterById } from './chapter-indexer';
import { db } from './db';
import { rootLogger } from './logger';
import {
  bullMqConnection,
  INDEX_CHAPTER_QUEUE_NAME,
  type IndexChapterJobData
} from './queue';
import { captureApiException } from './sentry';

const workerLogger = rootLogger.child({ process: 'rag-worker' });

async function processIndexChapterJob(job: Job<IndexChapterJobData>): Promise<void> {
  const { courseId, chapterId, courseSlug, force } = job.data;
  const startedAt = Date.now();

  workerLogger.info(
    { jobId: job.id, courseId, chapterId, force: Boolean(force), attempt: job.attemptsMade + 1 },
    'index_chapter_job_started'
  );

  const result = await indexChapterById({
    chapterId,
    courseId,
    courseSlug,
    force
  });

  if (!result.indexed) {
    workerLogger.warn({ chapterId }, 'index_chapter_skipped_not_found');
    return;
  }

  workerLogger.info(
    {
      jobId: job.id,
      courseId,
      chapterId,
      skipped: result.skipped,
      chunkCount: result.chunkCount,
      embeddedCount: result.embeddedCount,
      reusedCount: result.reusedCount,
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
      concurrency: 3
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
