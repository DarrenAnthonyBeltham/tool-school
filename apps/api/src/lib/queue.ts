import { createHash, randomUUID } from 'node:crypto';
import type {
  NotificationChannel,
  NotificationEventType,
  PlanTier
} from '@tool-school/shared';
import { Queue } from 'bullmq';
import { env } from '../env';
import { rootLogger } from './logger';
import { redis } from './redis';

export const INDEX_CHAPTER_QUEUE_NAME = 'index-chapter';
export const CHAT_POSTPROCESS_QUEUE_NAME = 'chat-postprocess';
export const NOTIFICATION_QUEUE_NAME = 'notification-dispatch';
export const PROGRESS_NUDGE_QUEUE_NAME = 'progress-nudge-sweep';
export const SUBSCRIPTION_LIFECYCLE_QUEUE_NAME = 'subscription-lifecycle-sweep';
export const WORKER_HEARTBEAT_KEY = 'ts:worker:heartbeat';

export interface IndexChapterJobData {
  courseId: string;
  chapterId: string;
  courseSlug?: string;
  force?: boolean;
}

export interface ChatPostprocessJobData {
  threadId: string;
  messageId: string;
  userId: string;
  courseId: string | null;
  planTier: PlanTier;
  modelId: string;
  openRouterGenerationId?: string | null;
  promptTokens: number;
  completionTokens: number;
}

export interface NotificationReceiptInfo {
  orderId: string;
  itemTitle: string;
  amountIdr: number;
  invoiceUrl: string;
  paidAt?: string;
}

export interface NotificationJobData {
  userId: string;
  eventType: NotificationEventType;
  subject: string;
  textBody: string;
  htmlBody?: string;
  channels?: NotificationChannel[];
  force?: boolean;
  idempotencyKey?: string;
  actionUrl?: string;
  actionLabel?: string;
  templateParams?: string[];
  receipt?: NotificationReceiptInfo;
}

export interface ProgressNudgeJobData {
  triggeredBy: 'cron' | 'manual';
  nowIso?: string;
}

export interface SubscriptionLifecycleJobData {
  triggeredBy: 'cron' | 'manual';
  nowIso?: string;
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

export const chatPostprocessQueue = new Queue<ChatPostprocessJobData>(
  CHAT_POSTPROCESS_QUEUE_NAME,
  {
    connection: bullMqConnection,
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000
      },
      removeOnComplete: 200,
      removeOnFail: 500
    }
  }
);

export const notificationQueue = new Queue<NotificationJobData>(
  NOTIFICATION_QUEUE_NAME,
  {
    connection: bullMqConnection,
    defaultJobOptions: {
      attempts: 4,
      backoff: {
        type: 'exponential',
        delay: 3000
      },
      removeOnComplete: 200,
      removeOnFail: 500
    }
  }
);

export const progressNudgeQueue = new Queue<ProgressNudgeJobData>(
  PROGRESS_NUDGE_QUEUE_NAME,
  {
    connection: bullMqConnection,
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 5000
      },
      removeOnComplete: 50,
      removeOnFail: 100
    }
  }
);

export const subscriptionLifecycleQueue = new Queue<SubscriptionLifecycleJobData>(
  SUBSCRIPTION_LIFECYCLE_QUEUE_NAME,
  {
    connection: bullMqConnection,
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 5000
      },
      removeOnComplete: 50,
      removeOnFail: 100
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

export async function enqueueChatPostprocessJob(
  data: ChatPostprocessJobData
): Promise<string | null> {
  try {
    const job = await chatPostprocessQueue.add('chat-postprocess', data, {
      jobId: `chat-post-${data.messageId}`
    });
    return String(job.id);
  } catch (error) {
    rootLogger.warn(
      { err: error, threadId: data.threadId, messageId: data.messageId },
      'chat_postprocess_enqueue_failed'
    );
    return null;
  }
}

export async function enqueueNotificationJob(
  data: NotificationJobData
): Promise<string> {
  const keyHash = data.idempotencyKey
    ? createHash('sha256').update(data.idempotencyKey).digest('hex').slice(0, 12)
    : data.userId.slice(0, 8);
  const attemptJobId = `notif-${keyHash}-${Date.now()}-${randomUUID().slice(0, 6)}`;
  const job = await notificationQueue.add('dispatch-notification', data, {
    jobId: attemptJobId
  });
  return String(job.id);
}

export async function registerProgressNudgeSchedule(): Promise<void> {
  await progressNudgeQueue.upsertJobScheduler(
    'progress-nudge-daily',
    {
      pattern: env.PROGRESS_NUDGE_CRON
    },
    {
      name: 'run-progress-nudge-sweep',
      data: { triggeredBy: 'cron' }
    }
  );
}

export async function registerSubscriptionLifecycleSchedule(): Promise<void> {
  await subscriptionLifecycleQueue.upsertJobScheduler(
    'subscription-lifecycle-daily',
    {
      pattern: env.SUBSCRIPTION_LIFECYCLE_CRON
    },
    {
      name: 'run-subscription-lifecycle-sweep',
      data: { triggeredBy: 'cron' }
    }
  );
}

export function startWorkerHeartbeat(workerName: string): () => void {
  const writeHeartbeat = () => {
    void redis
      .set(
        WORKER_HEARTBEAT_KEY,
        JSON.stringify({ workerName, timestamp: new Date().toISOString() }),
        'EX',
        90
      )
      .catch(() => undefined);
  };

  writeHeartbeat();
  const interval = setInterval(writeHeartbeat, 30_000);
  interval.unref();

  return () => {
    clearInterval(interval);
  };
}

export async function checkWorkerHeartbeat(): Promise<boolean> {
  try {
    const value = await redis.get(WORKER_HEARTBEAT_KEY);
    return Boolean(value);
  } catch {
    return false;
  }
}
