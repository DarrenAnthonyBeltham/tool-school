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
import { flushApiSentry, initApiSentry } from './lib/sentry';

initApiSentry('tool-school-worker');

const ragWorker = createRagWorker();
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

async function shutdown(signal: string): Promise<void> {
  rootLogger.info({ signal }, 'worker_shutting_down');
  stopHeartbeat();
  await Promise.allSettled([
    ragWorker.close(),
    notificationWorker.close(),
    progressNudgeWorker.close(),
    subscriptionLifecycleWorker.close(),
    pool.end(),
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
