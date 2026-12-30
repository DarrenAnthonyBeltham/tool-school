import { sessions, users } from '@tool-school/db';
import {
  activateCreatorSchema,
  AppError,
  updateAccountProfileSchema
} from '@tool-school/shared';
import { and, desc, eq, gt, ne, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { isGoogleOAuthEnabled } from '../lib/auth';
import { db, pool } from '../lib/db';
import { rootLogger } from '../lib/logger';
import { checkWorkerHeartbeat } from '../lib/queue';
import { redis } from '../lib/redis';
import { parseJsonBody, parseUuidParam } from '../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../middleware/auth';
import type { AppBindings } from '../types';

export const healthRoutes = new Hono<AppBindings>({ strict: false });

healthRoutes.get('/health', (c) => {
  return c.json({
    status: 'ok',
    timestamp: new Date().toISOString()
  });
});

const HEALTH_CHECK_TIMEOUT_MS = 3_000;

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs);
    timer.unref?.();
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

healthRoutes.get('/health/ready', async (c) => {
  const startedAt = Date.now();

  const [pgCheck, redisCheck, workerHealthy] = await Promise.all([
    (async () => {
      const t0 = Date.now();
      try {
        await withTimeout(db.execute(sql`SELECT 1`), HEALTH_CHECK_TIMEOUT_MS, 'postgres');
        return { ok: true, latencyMs: Date.now() - t0 };
      } catch {
        return { ok: false, latencyMs: Date.now() - t0 };
      }
    })(),
    (async () => {
      const t0 = Date.now();
      try {
        const pong = await withTimeout(redis.ping(), HEALTH_CHECK_TIMEOUT_MS, 'redis');
        return { ok: pong === 'PONG', latencyMs: Date.now() - t0 };
      } catch {
        return { ok: false, latencyMs: Date.now() - t0 };
      }
    })(),
    env.EMBED_WORKER
      ? Promise.resolve(true)
      : withTimeout(checkWorkerHeartbeat(), HEALTH_CHECK_TIMEOUT_MS, 'worker').catch(
          () => false
        )
  ]);

  const ready =
    pgCheck.ok && redisCheck.ok && (!env.REQUIRE_WORKER_HEARTBEAT || workerHealthy);
  const mem = process.memoryUsage();
  const activeConnections = Math.max(0, pool.totalCount - pool.idleCount);
  const utilizationPercent =
    env.DB_POOL_MAX > 0 ? Math.round((activeConnections / env.DB_POOL_MAX) * 100) : 0;

  if (pool.waitingCount > 0) {
    rootLogger.warn(
      {
        total: pool.totalCount,
        idle: pool.idleCount,
        waiting: pool.waitingCount,
        max: env.DB_POOL_MAX
      },
      'pg_pool_saturation_detected'
    );
  }

  return c.json(
    {
      status: ready ? 'ready' : 'degraded',
      timestamp: new Date().toISOString(),
      totalMs: Date.now() - startedAt,
      dependencies: {
        postgres: {
          ok: pgCheck.ok,
          latencyMs: pgCheck.latencyMs,
          pool: {
            max: env.DB_POOL_MAX,
            total: pool.totalCount,
            active: activeConnections,
            idle: pool.idleCount,
            waiting: pool.waitingCount,
            utilizationPercent
          }
        },
        redis: { ok: redisCheck.ok, latencyMs: redisCheck.latencyMs },
        worker: { ok: workerHealthy, embedded: env.EMBED_WORKER }
      },
      runtime: {
        rssMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
        uptimeSec: Math.round(process.uptime())
      }
    },
    ready ? 200 : 503
  );
});

healthRoutes.get('/api/auth-config', (c) => {
  return c.json({
    googleEnabled: isGoogleOAuthEnabled
  });
});

healthRoutes.get('/api/me', requireAuth, (c) => {
  const user = getAuthenticatedUser(c);
  return c.json({ user });
});

healthRoutes.patch('/api/me', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, updateAccountProfileSchema);

  const updated = await db
    .update(users)
    .set({
      name: body.name,
      updatedAt: new Date()
    })
    .where(eq(users.id, user.id))
    .returning({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      planTier: users.planTier
    });

  if (!updated[0]) {
    throw new AppError('NOT_FOUND', 404, 'User not found');
  }

  return c.json({ user: updated[0] });
});

healthRoutes.post('/api/me/become-creator', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  await parseJsonBody(c, activateCreatorSchema);

  if (user.role === 'CREATOR' || user.role === 'ADMIN') {
    return c.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        planTier: user.planTier
      },
      activated: false
    });
  }

  const updated = await db
    .update(users)
    .set({
      role: 'CREATOR',
      updatedAt: new Date()
    })
    .where(eq(users.id, user.id))
    .returning({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      planTier: users.planTier
    });

  if (!updated[0]) {
    throw new AppError('NOT_FOUND', 404, 'User not found');
  }

  return c.json({
    user: updated[0],
    activated: true
  });
});

healthRoutes.get('/api/me/sessions', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const currentSessionId = c.get('sessionId');
  const now = new Date();

  const rows = await db
    .select({
      id: sessions.id,
      ipAddress: sessions.ipAddress,
      userAgent: sessions.userAgent,
      createdAt: sessions.createdAt,
      expiresAt: sessions.expiresAt
    })
    .from(sessions)
    .where(and(eq(sessions.userId, user.id), gt(sessions.expiresAt, now)))
    .orderBy(desc(sessions.createdAt))
    .limit(25);

  return c.json({
    items: rows.map((row) => ({
      ...row,
      isCurrent: row.id === currentSessionId
    }))
  });
});

healthRoutes.delete('/api/me/sessions/:sessionId', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const sessionId = parseUuidParam(c.req.param('sessionId'), 'sessionId');

  const deleted = await db
    .delete(sessions)
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, user.id)))
    .returning({ id: sessions.id });

  if (!deleted[0]) {
    throw new AppError('NOT_FOUND', 404, 'Active session not found');
  }

  return c.json({ revoked: true, sessionId });
});

healthRoutes.post('/api/me/sessions/revoke-others', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const currentSessionId = c.get('sessionId');

  const conditions = [eq(sessions.userId, user.id)];
  if (currentSessionId) {
    conditions.push(ne(sessions.id, currentSessionId));
  }

  const deleted = await db
    .delete(sessions)
    .where(and(...conditions))
    .returning({ id: sessions.id });

  return c.json({ revokedCount: deleted.length });
});