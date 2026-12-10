import { serve } from '@hono/node-server';
import { createApp } from './app';
import { env } from './env';
import { pool } from './lib/db';
import { rootLogger } from './lib/logger';
import {
  createNotificationWorker,
  createProgressNudgeWorker,
  createSubscriptionLifecycleWorker
} from './lib/nudge-worker';
import {
  checkWorkerHeartbeat,
  indexChapterQueue,
  notificationQueue,
  progressNudgeQueue,
  registerProgressNudgeSchedule,
  registerSubscriptionLifecycleSchedule,
  startWorkerHeartbeat,
  subscriptionLifecycleQueue
} from './lib/queue';
import { createRagWorker } from './lib/rag-worker';
import { redis } from './lib/redis';
import { flushApiSentry, initApiSentry } from './lib/sentry';

initApiSentry('tool-school-api');

const app = createApp();
const embeddedRagWorker = env.EMBED_WORKER ? createRagWorker() : null;
const embeddedNotificationWorker = env.EMBED_WORKER ? createNotificationWorker() : null;
const embeddedNudgeWorker = env.EMBED_WORKER ? createProgressNudgeWorker() : null;
const embeddedSubWorker = env.EMBED_WORKER ? createSubscriptionLifecycleWorker() : null;
const stopHeartbeat = env.EMBED_WORKER ? startWorkerHeartbeat('tool-school-api-embedded') : null;

if (env.EMBED_WORKER) {
  void Promise.all([
    registerProgressNudgeSchedule(),
    registerSubscriptionLifecycleSchedule()
  ]).catch((error) => {
    rootLogger.warn({ err: error }, 'embedded_worker_schedule_registration_failed');
  });
} else if (env.NODE_ENV === 'production') {
  void (async () => {
    const maxAttempts = env.REQUIRE_WORKER_HEARTBEAT ? 5 : 1;
    let alive = false;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      alive = await checkWorkerHeartbeat();
      if (alive) {
        return;
      }
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    }

    rootLogger.error(
      { embedWorker: false, requireWorkerHeartbeat: env.REQUIRE_WORKER_HEARTBEAT },
      'no_active_worker_heartbeat_detected_set_EMBED_WORKER_true_or_start_worker_service'
    );
    if (env.REQUIRE_WORKER_HEARTBEAT) {
      process.exit(1);
    }
  })();
}

const server = serve(
  {
    fetch: app.fetch,
    port: env.API_PORT
  },
  (info) => {
    rootLogger.info(
      {
        port: info.port,
        embedWorker: env.EMBED_WORKER,
        url: `http://localhost:${info.port}`
      },
      'api_server_started'
    );
  }
);

async function shutdown(signal: string): Promise<void> {
  rootLogger.info({ signal }, 'api_server_shutting_down');
  server.close();
  stopHeartbeat?.();
  await Promise.allSettled([
    embeddedRagWorker ? embeddedRagWorker.close() : Promise.resolve(),
    embeddedNotificationWorker ? embeddedNotificationWorker.close() : Promise.resolve(),
    embeddedNudgeWorker ? embeddedNudgeWorker.close() : Promise.resolve(),
    embeddedSubWorker ? embeddedSubWorker.close() : Promise.resolve(),
    indexChapterQueue.close(),
    notificationQueue.close(),
    progressNudgeQueue.close(),
    subscriptionLifecycleQueue.close(),
    pool.end(),
    redis.quit(),
    flushApiSentry()
  ]);
  process.exit(0);
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
