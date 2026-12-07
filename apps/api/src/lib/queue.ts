import { Queue, type ConnectionOptions } from 'bullmq';
import { env } from '../env';

export const INDEX_CHAPTER_QUEUE_NAME = 'index-chapter';

export interface IndexChapterJobData {
  courseId: string;
  chapterId: string;
  courseSlug: string;
}

export function buildBullMqConnection(redisUrl: string): ConnectionOptions {
  const parsed = new URL(redisUrl);
  const port = parsed.port ? Number(parsed.port) : 6379;
  const dbPath = parsed.pathname.replace(/^\//, '');
  const dbNumber = dbPath.length > 0 ? Number(dbPath) : 0;

  return {
    host: parsed.hostname || 'localhost',
    port: Number.isFinite(port) ? port : 6379,
    username: parsed.username || undefined,
    password: parsed.password || undefined,
    db: Number.isFinite(dbNumber) ? dbNumber : 0,
    maxRetriesPerRequest: null
  };
}

export const bullMqConnection = buildBullMqConnection(env.REDIS_URL);

export const indexChapterQueue = new Queue<IndexChapterJobData>(
  INDEX_CHAPTER_QUEUE_NAME,
  {
    connection: bullMqConnection,
    defaultJobOptions: {
      attempts: 4,
      backoff: {
        type: 'exponential',
        delay: 2000
      },
      removeOnComplete: 100,
      removeOnFail: 200
    }
  }
);

export async function enqueueChapterIndexJob(data: IndexChapterJobData): Promise<string> {
  const job = await indexChapterQueue.add('index-chapter', data, {
    jobId: `chapter-${data.chapterId}-${Date.now()}`
  });
  return job.id ?? data.chapterId;
}