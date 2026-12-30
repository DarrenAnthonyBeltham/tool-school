import { createChatPostprocessWorker } from './lib/chat-postprocess-worker';
import { pool } from './lib/db';
import { rootLogger } from './lib/logger';
import {
  createNotificationWorker,
  createProgressNudgeWorker,
  createSubscriptionLifecycleWorker
} from './lib/nudge-worker';
import {
  registerProgressNudgeSchedule,
  registerSubscriptionLifecycleSchedule,
  startWorkerHeartbeat
} from './lib/queue';
import { createRagWorker } from './lib/rag-worker';
import { createLabGradeWorker } from './lib/lab-grade-worker';
import { redis } from './lib/redis';
import { captureApiException, flushApiSentry, initApiSentry } from './lib/sentry';

initApiSentry('tool-school-worker');

const ragWorker = createRagWorker();
const labGradeWorker = createLabGradeWorker();
const chatPostprocessWorker = createChatPostprocessWorker();
const notificationWorker = createNotificationWorker();
const progressNudgeWorker = createProgressNudgeWorker();
const subscriptionLifecycleWorker = createSubscriptionLifecycleWorker();
const stopHeartbeat = startWorkerHeartbeat('tool-school-worker');

void Promise.all([
  registerProgressNudgeSchedule(),
  registerSubscriptionLifecycleSchedule()
]).catch((error) => {
  rootLogger.error({ err: error }, 'worker_schedule_registration_failed');
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  const forceExitTimer = setTimeout(() => {
    rootLogger.error({ signal }, 'worker_forced_exit_after_timeout');
    process.exit(1);
  }, 15_000);
  forceExitTimer.unref();

  rootLogger.info({ signal }, 'worker_shutting_down');
  stopHeartbeat();
  await Promise.allSettled([
    ragWorker.close(),
    labGradeWorker.close(),
    chatPostprocessWorker.close(),
    notificationWorker.close(),
    progressNudgeWorker.close(),
    subscriptionLifecycleWorker.close(),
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
  rootLogger.fatal({ err: reason }, 'worker_unhandled_promise_rejection');
  captureApiException(reason, { source: 'unhandledRejection' });
});

process.on('uncaughtException', (error) => {
  rootLogger.fatal({ err: error }, 'worker_uncaught_exception');
  captureApiException(error, { source: 'uncaughtException' });
  void shutdown('uncaughtException');
});
