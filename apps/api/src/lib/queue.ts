import { Queue } from 'bullmq';
import { env } from '../env';

export const INDEX_CHAPTER_QUEUE_NAME = 'index-chapter';

export interface IndexChapterJobData {
  courseId: string;
  chapterId: string;
  courseSlug?: string;
}

function buildBullMqConnection(redisUrl: string) {
  const parsed = new URL(redisUrl);
  const useTls = parsed.protocol === 'rediss:';

  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    tls: useTls ? {} : undefined,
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

export async function enqueueChapterIndexJob(
  data: IndexChapterJobData
): Promise<string> {
  const job = await indexChapterQueue.add('index-chapter', data, {
    jobId: `chapter-${data.chapterId}-${Date.now()}`
  });
  return String(job.id);
}