import { serve } from '@hono/node-server';
import { createApp } from './app';
import { env } from './env';
import { createChatPostprocessWorker } from './lib/chat-postprocess-worker';
import { pool } from './lib/db';
import { rootLogger } from './lib/logger';
import {
  createNotificationWorker,
  createProgressNudgeWorker,
  createSubscriptionLifecycleWorker
} from './lib/nudge-worker';
import {
  chatPostprocessQueue,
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
import { captureApiException, flushApiSentry, initApiSentry } from './lib/sentry';

initApiSentry('tool-school-api');

const app = createApp();
const embeddedRagWorker = env.EMBED_WORKER ? createRagWorker() : null;
const embeddedChatPostprocessWorker = env.EMBED_WORKER
  ? createChatPostprocessWorker()
  : null;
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
    const maxAttempts = env.REQUIRE_WORKER_HEARTBEAT ? 10 : 1;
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

if ('keepAliveTimeout' in server) {
  server.keepAliveTimeout = 65_000;
}
if ('headersTimeout' in server) {
  server.headersTimeout = 66_000;
}
if ('requestTimeout' in server) {
  server.requestTimeout = 120_000;
}

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  const forceExitTimer = setTimeout(() => {
    rootLogger.error({ signal }, 'api_server_forced_exit_after_timeout');
    process.exit(1);
  }, 15_000);
  forceExitTimer.unref();

  rootLogger.info({ signal }, 'api_server_shutting_down');
  server.close();
  stopHeartbeat?.();
  await Promise.allSettled([
    embeddedRagWorker ? embeddedRagWorker.close() : Promise.resolve(),
    embeddedChatPostprocessWorker
      ? embeddedChatPostprocessWorker.close()
      : Promise.resolve(),
    embeddedNotificationWorker ? embeddedNotificationWorker.close() : Promise.resolve(),
    embeddedNudgeWorker ? embeddedNudgeWorker.close() : Promise.resolve(),
    embeddedSubWorker ? embeddedSubWorker.close() : Promise.resolve(),
    indexChapterQueue.close(),
    chatPostprocessQueue.close(),
    notificationQueue.close(),
    progressNudgeQueue.close(),
    subscriptionLifecycleQueue.close(),
    pool.end(),
    redis.quit(),
    flushApiSentry()
  ]);
  clearTimeout(forceExitTimer);
  process.exit(0);
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

process.on('unhandledRejection', (reason) => {
  rootLogger.fatal({ err: reason }, 'api_unhandled_promise_rejection');
  captureApiException(reason, { source: 'unhandledRejection' });
});

process.on('uncaughtException', (error) => {
  rootLogger.fatal({ err: error }, 'api_uncaught_exception');
  captureApiException(error, { source: 'uncaughtException' });
  void shutdown('uncaughtException');
});
