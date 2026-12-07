import { pool } from './lib/db';
import { rootLogger } from './lib/logger';
import { createRagWorker } from './lib/rag-worker';
import { flushApiSentry, initApiSentry } from './lib/sentry';

initApiSentry('tool-school-worker');

const worker = createRagWorker();

async function shutdown(signal: string): Promise<void> {
  rootLogger.info({ signal }, 'rag_worker_shutting_down');
  await worker.close();
  await Promise.allSettled([pool.end(), flushApiSentry()]);
  process.exit(0);
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});