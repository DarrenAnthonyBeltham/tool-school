import { notificationLogs, notificationPreferences, users } from '@tool-school/db';
import {
  AppError,
  normalizeWhatsappPhone,
  sendTestNotificationSchema,
  updateNotificationPreferencesSchema
} from '@tool-school/shared';
import { desc, eq } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { env } from '../env';
import { db } from '../lib/db';
import {
  dispatchLifecycleNotification,
  getNotificationProviderStatus
} from '../lib/notifications';
import { redis } from '../lib/redis';
import { verifyUnsubscribeToken } from '../lib/signed-tokens';
import { parseJsonBody } from '../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../middleware/auth';
import type { AppBindings } from '../types';

export const notificationRoutes = new Hono<AppBindings>();
export const publicNotificationRoutes = new Hono<AppBindings>();

const UNSUBSCRIBE_PAGE_STYLES =
  'font-family:Inter,system-ui,-apple-system,sans-serif;max-width:520px;margin:48px auto;padding:32px;border:1px solid #e4e4e7;border-radius:12px;background:#fafafa;';

function renderUnsubscribePage(params: {
  title: string;
  message: string;
  status: 'success' | 'error';
}): string {
  const accent = params.status === 'success' ? '#059669' : '#dc2626';
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8"/>',
    '<meta name="robots" content="noindex,nofollow"/>',
    '<title>Tool School — Email Preferences</title></head>',
    `<body style="${UNSUBSCRIBE_PAGE_STYLES}">`,
    `<p style="margin:0 0 8px;font-family:monospace;font-size:12px;color:${accent};text-transform:uppercase;letter-spacing:0.08em;">${params.status === 'success' ? 'Unsubscribed' : 'Link problem'}</p>`,
    `<h1 style="margin:0 0 12px;font-size:22px;color:#18181b;">${params.title}</h1>`,
    `<p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#3f3f46;">${params.message}</p>`,
    '<a href="/billing#notifications" style="display:inline-block;background:#4f46e5;color:#fff;font-size:13px;font-weight:600;padding:10px 16px;border-radius:8px;text-decoration:none;">Manage notification settings</a>',
    '</body></html>'
  ].join('');
}

async function handleUnsubscribe(context: Context<AppBindings>, token: string) {
  const verified = verifyUnsubscribeToken(token.trim());
  if (!verified) {
    return context.html(
      renderUnsubscribePage({
        status: 'error',
        title: 'This unsubscribe link is invalid or expired',
        message:
          'The link may have been truncated by your email client. Sign in and update your email alerts from the Billing & Notification Settings page.'
      }),
      400
    );
  }

  const userRows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, verified.userId))
    .limit(1);

  if (!userRows[0]) {
    return context.html(
      renderUnsubscribePage({
        status: 'error',
        title: 'Account not found',
        message: 'This unsubscribe link no longer points to an active Tool School account.'
      }),
      404
    );
  }

  const now = new Date();
  await db
    .insert(notificationPreferences)
    .values({
      userId: verified.userId,
      emailEnabled: false,
      whatsappEnabled: false,
      whatsappPhone: null,
      enrollmentAlerts: true,
      progressNudges: true,
      certificateAlerts: true,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: notificationPreferences.userId,
      set: {
        emailEnabled: false,
        updatedAt: now
      }
    });

  return context.html(
    renderUnsubscribePage({
      status: 'success',
      title: 'You have been unsubscribed from non-transactional email alerts',
      message:
        'Non-transactional email alerts (progress nudges, expiration reminders, and lab updates) are now off. Any WhatsApp notification settings remain unchanged and can be updated from your Billing Portal. Transactional purchase receipts, PDF invoices, and earned certificate credentials will still be emailed.'
    }),
    200
  );
}

publicNotificationRoutes.get('/:token', async (c) =>
  handleUnsubscribe(c, c.req.param('token'))
);
publicNotificationRoutes.post('/:token', async (c) =>
  handleUnsubscribe(c, c.req.param('token'))
);

const TEST_NOTIFICATION_LIMIT_PER_HOUR = 5;
const TEST_NOTIFICATION_WINDOW_SECONDS = 3600;
const fallbackTestRateBuckets = new Map<string, { count: number; resetAt: number }>();

async function enforceTestNotificationRateLimit(userId: string): Promise<void> {
  const key = `ts:notif:test-limit:${userId}`;
  try {
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, TEST_NOTIFICATION_WINDOW_SECONDS);
    }
    if (count > TEST_NOTIFICATION_LIMIT_PER_HOUR) {
      throw new AppError(
        'RATE_LIMITED',
        429,
        `Test notification limit reached (${TEST_NOTIFICATION_LIMIT_PER_HOUR} per hour). Please wait before sending another test.`
      );
    }
    return;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
  }

  const now = Date.now();
  const existing = fallbackTestRateBuckets.get(userId);
  if (!existing || existing.resetAt <= now) {
    fallbackTestRateBuckets.set(userId, {
      count: 1,
      resetAt: now + TEST_NOTIFICATION_WINDOW_SECONDS * 1000
    });
    return;
  }

  existing.count += 1;
  if (existing.count > TEST_NOTIFICATION_LIMIT_PER_HOUR) {
    throw new AppError(
      'RATE_LIMITED',
      429,
      `Test notification limit reached (${TEST_NOTIFICATION_LIMIT_PER_HOUR} per hour). Please wait before sending another test.`
    );
  }
}

notificationRoutes.use('*', requireAuth);

notificationRoutes.get('/preferences', async (c) => {
  const user = getAuthenticatedUser(c);

  const [prefRows, logs] = await Promise.all([
    db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, user.id))
      .limit(1),
    db
      .select()
      .from(notificationLogs)
      .where(eq(notificationLogs.userId, user.id))
      .orderBy(desc(notificationLogs.createdAt))
      .limit(10)
  ]);

  const preferences = prefRows[0] ?? {
    userId: user.id,
    emailEnabled: true,
    whatsappEnabled: false,
    whatsappPhone: null,
    enrollmentAlerts: true,
    progressNudges: true,
    certificateAlerts: true,
    updatedAt: new Date()
  };

  return c.json({
    preferences,
    providers: getNotificationProviderStatus(),
    recentLogs: logs
  });
});

notificationRoutes.put('/preferences', async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, updateNotificationPreferencesSchema);
  const normalizedPhone = normalizeWhatsappPhone(body.whatsappPhone);
  const now = new Date();

  const upserted = await db
    .insert(notificationPreferences)
    .values({
      userId: user.id,
      emailEnabled: body.emailEnabled,
      whatsappEnabled: body.whatsappEnabled,
      whatsappPhone: normalizedPhone,
      enrollmentAlerts: body.enrollmentAlerts,
      progressNudges: body.progressNudges,
      certificateAlerts: body.certificateAlerts,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: notificationPreferences.userId,
      set: {
        emailEnabled: body.emailEnabled,
        whatsappEnabled: body.whatsappEnabled,
        whatsappPhone: normalizedPhone,
        enrollmentAlerts: body.enrollmentAlerts,
        progressNudges: body.progressNudges,
        certificateAlerts: body.certificateAlerts,
        updatedAt: now
      }
    })
    .returning();

  return c.json({
    preferences: upserted[0],
    providers: getNotificationProviderStatus()
  });
});

notificationRoutes.post('/test', async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, sendTestNotificationSchema);

  await enforceTestNotificationRateLimit(user.id);

  if (body.channel === 'WHATSAPP') {
    const prefRows = await db
      .select({ whatsappPhone: notificationPreferences.whatsappPhone })
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, user.id))
      .limit(1);

    if (!normalizeWhatsappPhone(prefRows[0]?.whatsappPhone)) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        'Save a valid WhatsApp phone number first before sending a test WhatsApp alert'
      );
    }
  }

  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  const learnUrl = `${appUrl}/learn`;
  const deliveries = await dispatchLifecycleNotification({
    userId: user.id,
    eventType: 'PROGRESS_NUDGE',
    subject: 'Tool School Lifecycle Alert Test',
    textBody: `Hi ${user.name}, your Tool School ${body.channel === 'WHATSAPP' ? 'WhatsApp' : 'Email'} lifecycle notifications are connected.`,
    actionUrl: learnUrl,
    actionLabel: 'Open Learning Space',
    templateParams: [user.name, 'Lifecycle Alert Test', learnUrl],
    channels: [body.channel],
    force: true
  });

  const logs = await db
    .select()
    .from(notificationLogs)
    .where(eq(notificationLogs.userId, user.id))
    .orderBy(desc(notificationLogs.createdAt))
    .limit(10);

  return c.json({
    deliveries,
    recentLogs: logs
  });
});
