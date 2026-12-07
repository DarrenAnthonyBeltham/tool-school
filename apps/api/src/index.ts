import { serve } from '@hono/node-server';
import { createApp } from './app';
import { env } from './env';
import { pool } from './lib/db';
import { rootLogger } from './lib/logger';
import { indexChapterQueue } from './lib/queue';
import { createRagWorker } from './lib/rag-worker';
import { redis } from './lib/redis';
import { flushApiSentry, initApiSentry } from './lib/sentry';

initApiSentry('tool-school-api');

const app = createApp();
const embeddedWorker = env.EMBED_WORKER ? createRagWorker() : null;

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
  await Promise.allSettled([
    embeddedWorker ? embeddedWorker.close() : Promise.resolve(),
    indexChapterQueue.close(),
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