import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { db } from '../lib/db';
import { checkWorkerHeartbeat } from '../lib/queue';
import { redis } from '../lib/redis';
import { getAuthenticatedUser, requireAuth } from '../middleware/auth';
import type { AppBindings } from '../types';

export const healthRoutes = new Hono<AppBindings>({ strict: false });

healthRoutes.get('/health', (c) => {
  return c.json({
    status: 'ok',
    timestamp: new Date().toISOString()
  });
});

healthRoutes.get('/health/ready', async (c) => {
  const startedAt = Date.now();
  let postgresOk = false;
  let redisOk = false;
  let postgresMs = 0;
  let redisMs = 0;

  try {
    const pgStart = Date.now();
    await db.execute(sql`SELECT 1`);
    postgresMs = Date.now() - pgStart;
    postgresOk = true;
  } catch {
    postgresOk = false;
  }

  try {
    const redisStart = Date.now();
    const pong = await redis.ping();
    redisMs = Date.now() - redisStart;
    redisOk = pong === 'PONG';
  } catch {
    redisOk = false;
  }

  const workerHealthy = env.EMBED_WORKER ? true : await checkWorkerHeartbeat();
  const ready = postgresOk && redisOk && (!env.REQUIRE_WORKER_HEARTBEAT || workerHealthy);

  return c.json(
    {
      status: ready ? 'ready' : 'degraded',
      timestamp: new Date().toISOString(),
      totalMs: Date.now() - startedAt,
      dependencies: {
        postgres: { ok: postgresOk, latencyMs: postgresMs },
        redis: { ok: redisOk, latencyMs: redisMs },
        worker: { ok: workerHealthy, embedded: env.EMBED_WORKER }
      }
    },
    ready ? 200 : 503
  );
});

healthRoutes.get('/api/me', requireAuth, (c) => {
  const user = getAuthenticatedUser(c);
  return c.json({ user });
});