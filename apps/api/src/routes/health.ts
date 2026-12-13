import { users } from '@tool-school/db';
import {
  activateCreatorSchema,
  AppError,
  updateAccountProfileSchema
} from '@tool-school/shared';
import { eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { isGoogleOAuthEnabled } from '../lib/auth';
import { db } from '../lib/db';
import { checkWorkerHeartbeat } from '../lib/queue';
import { redis } from '../lib/redis';
import { parseJsonBody } from '../lib/validation';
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