import {
  certificates,
  chapterProgress,
  chapters,
  courseLabs,
  courses,
  enrollments,
  labSubmissions,
  notificationPreferences,
  users
} from '@tool-school/db';
import { Worker, type Job } from 'bullmq';
import { and, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import { env } from '../env';
import { db } from './db';
import { rootLogger } from './logger';
import {
  buildIsoWeekKey,
  dispatchLifecycleNotification
} from './notifications';
import {
  bullMqConnection,
  NOTIFICATION_QUEUE_NAME,
  PROGRESS_NUDGE_QUEUE_NAME,
  SUBSCRIPTION_LIFECYCLE_QUEUE_NAME,
  type NotificationJobData,
  type ProgressNudgeJobData,
  type SubscriptionLifecycleJobData
} from './queue';
import { invalidateUserBillingCaches } from './redis';
import { captureApiException } from './sentry';

const nudgeLogger = rootLogger.child({ process: 'notification-worker' });
const INACTIVITY_THRESHOLD_DAYS = 7;

export interface ProgressNudgeSweepSummary {
  scannedEnrollments: number;
  nudgesDispatched: number;
  certificateReadyNudges: number;
  inactivityNudges: number;
}

export async function runProgressNudgeSweep(
  now: Date = new Date()
): Promise<ProgressNudgeSweepSummary> {
  const isoWeek = buildIsoWeekKey(now);
  const appBase = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  const cutoffMs = now.getTime() - INACTIVITY_THRESHOLD_DAYS * 24 * 60 * 60 * 1000;

  const activeRows = await db
    .select({
      userId: enrollments.userId,
      courseId: enrollments.courseId,
      enrolledAt: enrollments.enrolledAt,
      courseSlug: courses.slug,
      courseTitle: courses.title,
      userName: users.name,
      progressNudges: notificationPreferences.progressNudges
    })
    .from(enrollments)
    .innerJoin(courses, eq(enrollments.courseId, courses.id))
    .innerJoin(users, eq(enrollments.userId, users.id))
    .leftJoin(notificationPreferences, eq(notificationPreferences.userId, enrollments.userId))
    .where(and(eq(enrollments.status, 'ACTIVE'), eq(courses.status, 'PUBLISHED')));

  if (activeRows.length === 0) {
    return {
      scannedEnrollments: 0,
      nudgesDispatched: 0,
      certificateReadyNudges: 0,
      inactivityNudges: 0
    };
  }

  const courseIds = [...new Set(activeRows.map((row) => row.courseId))];
  const userIds = [...new Set(activeRows.map((row) => row.userId))];

  const [chapterCountRows, labCountRows, progressRows, passedLabRows, certRows] =
    await Promise.all([
      db
        .select({
          courseId: chapters.courseId,
          total: sql<number>`count(*)::int`
        })
        .from(chapters)
        .where(inArray(chapters.courseId, courseIds))
        .groupBy(chapters.courseId),
      db
        .select({
          courseId: courseLabs.courseId,
          total: sql<number>`count(*)::int`
        })
        .from(courseLabs)
        .where(inArray(courseLabs.courseId, courseIds))
        .groupBy(courseLabs.courseId),
      db
        .select({
          userId: chapterProgress.userId,
          courseId: chapters.courseId,
          completedCount: sql<number>`count(*) filter (where ${chapterProgress.isCompleted} = true)::int`,
          lastActivityAt: sql<Date | null>`max(${chapterProgress.updatedAt})`
        })
        .from(chapterProgress)
        .innerJoin(chapters, eq(chapterProgress.chapterId, chapters.id))
        .where(
          and(
            inArray(chapterProgress.userId, userIds),
            inArray(chapters.courseId, courseIds)
          )
        )
        .groupBy(chapterProgress.userId, chapters.courseId),
      db
        .select({
          userId: labSubmissions.userId,
          courseId: courseLabs.courseId,
          passedCount: sql<number>`count(*)::int`
        })
        .from(labSubmissions)
        .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
        .where(
          and(
            inArray(labSubmissions.userId, userIds),
            inArray(courseLabs.courseId, courseIds),
            eq(labSubmissions.status, 'PASSED')
          )
        )
        .groupBy(labSubmissions.userId, courseLabs.courseId),
      db
        .select({
          userId: certificates.userId,
          courseId: certificates.courseId
        })
        .from(certificates)
        .where(
          and(
            inArray(certificates.userId, userIds),
            inArray(certificates.courseId, courseIds)
          )
        )
    ]);

  const chapterCountMap = new Map(chapterCountRows.map((r) => [r.courseId, r.total]));
  const labCountMap = new Map(labCountRows.map((r) => [r.courseId, r.total]));
  const progressMap = new Map(
    progressRows.map((r) => [
      `${r.userId}:${r.courseId}`,
      { completedCount: r.completedCount, lastActivityAt: r.lastActivityAt }
    ])
  );
  const passedLabMap = new Map(
    passedLabRows.map((r) => [`${r.userId}:${r.courseId}`, r.passedCount])
  );
  const certSet = new Set(certRows.map((r) => `${r.userId}:${r.courseId}`));

  const NUDGE_BATCH_SIZE = 10;
  let nudgesDispatched = 0;
  let certificateReadyNudges = 0;
  let inactivityNudges = 0;

  const processEnrollmentRow = async (row: (typeof activeRows)[number]) => {
    if (row.progressNudges === false) {
      return;
    }

    const key = `${row.userId}:${row.courseId}`;
    const totalChapters = chapterCountMap.get(row.courseId) ?? 0;
    const totalLabs = labCountMap.get(row.courseId) ?? 0;
    const progress = progressMap.get(key);
    const completedChapters = progress?.completedCount ?? 0;
    const passedLabs = passedLabMap.get(key) ?? 0;
    const hasCertificate = certSet.has(key);
    const learnUrl = `${appBase}/learn/${row.courseSlug}`;

    if (
      totalChapters > 0 &&
      completedChapters >= totalChapters &&
      passedLabs >= totalLabs &&
      !hasCertificate
    ) {
      const results = await dispatchLifecycleNotification({
        userId: row.userId,
        eventType: 'PROGRESS_NUDGE',
        idempotencyKey: `PROGRESS_NUDGE:CERT_READY:${row.userId}:${row.courseId}:${isoWeek}`,
        subject: `Your certificate for ${row.courseTitle} is ready to claim`,
        textBody: `Hi ${row.userName},\n\nYou have completed all ${totalChapters} chapters${totalLabs > 0 ? ` and passed all ${totalLabs} verified labs` : ''} in "${row.courseTitle}".\n\nClaim your verifiable PDF certificate and add it to LinkedIn right now.`,
        actionUrl: learnUrl,
        actionLabel: 'Claim Certificate',
        templateParams: [row.userName, row.courseTitle, learnUrl]
      });

      if (results.some((item) => !item.deduplicated && item.status !== 'SKIPPED')) {
        nudgesDispatched += 1;
        certificateReadyNudges += 1;
      }
      return;
    }

    const lastActivity = progress?.lastActivityAt
      ? new Date(progress.lastActivityAt)
      : new Date(row.enrolledAt);

    if (lastActivity.getTime() <= cutoffMs && totalChapters > 0) {
      const completionPercent = Math.round((completedChapters / totalChapters) * 100);
      const isMidCourseStall = completionPercent >= 50 && completionPercent < 100;
      const subject = isMidCourseStall
        ? `You are ${completionPercent}% through ${row.courseTitle} — finish strong`
        : `Pick up where you left off in ${row.courseTitle}`;
      const textBody = isMidCourseStall
        ? `Hi ${row.userName},\n\nYou have already completed ${completedChapters}/${totalChapters} chapters (${completionPercent}%) in "${row.courseTitle}".\n\nFinish the remaining chapters${totalLabs > passedLabs ? ` and ${totalLabs - passedLabs} lab(s)` : ''} this week to unlock your verified certificate.`
        : `Hi ${row.userName},\n\nIt has been over ${INACTIVITY_THRESHOLD_DAYS} days since your last session in "${row.courseTitle}" (${completedChapters}/${totalChapters} chapters completed).\n\nSpend 20 minutes today completing the next chapter and keeping your engineering momentum alive.`;

      const results = await dispatchLifecycleNotification({
        userId: row.userId,
        eventType: 'PROGRESS_NUDGE',
        idempotencyKey: `PROGRESS_NUDGE:INACTIVE:${row.userId}:${row.courseId}:${isoWeek}`,
        subject,
        textBody,
        actionUrl: learnUrl,
        actionLabel: 'Resume Playbook',
        templateParams: [row.userName, row.courseTitle, learnUrl]
      });

      if (results.some((item) => !item.deduplicated && item.status !== 'SKIPPED')) {
        nudgesDispatched += 1;
        inactivityNudges += 1;
      }
    }
  };

  for (let i = 0; i < activeRows.length; i += NUDGE_BATCH_SIZE) {
    const batch = activeRows.slice(i, i + NUDGE_BATCH_SIZE);
    await Promise.allSettled(batch.map((row) => processEnrollmentRow(row)));
  }

  nudgeLogger.info(
    {
      isoWeek,
      scannedEnrollments: activeRows.length,
      nudgesDispatched,
      certificateReadyNudges,
      inactivityNudges
    },
    'progress_nudge_sweep_completed'
  );

  return {
    scannedEnrollments: activeRows.length,
    nudgesDispatched,
    certificateReadyNudges,
    inactivityNudges
  };
}

export function createNotificationWorker(): Worker<NotificationJobData> {
  const worker = new Worker<NotificationJobData>(
    NOTIFICATION_QUEUE_NAME,
    async (job: Job<NotificationJobData>) => {
      await dispatchLifecycleNotification(job.data, { throwOnProviderFailure: true });
    },
    {
      connection: bullMqConnection,
      concurrency: 5
    }
  );

  worker.on('failed', (job, error) => {
    nudgeLogger.error(
      {
        jobId: job?.id,
        userId: job?.data.userId,
        eventType: job?.data.eventType,
        attemptsMade: job?.attemptsMade,
        err: error
      },
      'notification_job_failed'
    );
    captureApiException(error, {
      jobId: job?.id,
      userId: job?.data.userId,
      eventType: job?.data.eventType
    });
  });

  worker.on('ready', () => {
    nudgeLogger.info({ queue: NOTIFICATION_QUEUE_NAME }, 'notification_worker_ready');
  });

  return worker;
}

export function createProgressNudgeWorker(): Worker<ProgressNudgeJobData> {
  const worker = new Worker<ProgressNudgeJobData>(
    PROGRESS_NUDGE_QUEUE_NAME,
    async (job: Job<ProgressNudgeJobData>) => {
      const now = job.data.nowIso ? new Date(job.data.nowIso) : new Date();
      await runProgressNudgeSweep(now);
    },
    {
      connection: bullMqConnection,
      concurrency: 1
    }
  );

  worker.on('failed', (job, error) => {
    nudgeLogger.error({ jobId: job?.id, err: error }, 'progress_nudge_job_failed');
    captureApiException(error, { jobId: job?.id });
  });

  worker.on('ready', () => {
    nudgeLogger.info({ queue: PROGRESS_NUDGE_QUEUE_NAME }, 'progress_nudge_worker_ready');
  });

  return worker;
}

export interface SubscriptionLifecycleSweepSummary {
  scannedSubscribers: number;
  downgradedCount: number;
  renewalRemindersSent: number;
}

export async function runSubscriptionLifecycleSweep(
  now: Date = new Date()
): Promise<SubscriptionLifecycleSweepSummary> {
  const appBase = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  const renewalWindowMs = 3 * 24 * 60 * 60 * 1000;
  const dateKey = now.toISOString().slice(0, 10);

  const paidSubscribers = await db
    .select({
      id: users.id,
      name: users.name,
      planTier: users.planTier,
      planBillingCycle: users.planBillingCycle,
      planExpiresAt: users.planExpiresAt
    })
    .from(users)
    .where(and(ne(users.planTier, 'FREE'), isNotNull(users.planExpiresAt)));

  const SUBSCRIPTION_BATCH_SIZE = 10;
  let downgradedCount = 0;
  let renewalRemindersSent = 0;

  const processSubscriber = async (subscriber: (typeof paidSubscribers)[number]) => {
    if (!subscriber.planExpiresAt) {
      return;
    }

    const expiresMs = new Date(subscriber.planExpiresAt).getTime();
    const billingUrl = `${appBase}/billing`;

    if (expiresMs <= now.getTime()) {
      await db
        .update(users)
        .set({
          planTier: 'FREE',
          planBillingCycle: 'MONTHLY',
          planExpiresAt: null,
          updatedAt: now
        })
        .where(eq(users.id, subscriber.id));

      await invalidateUserBillingCaches(subscriber.id);
      downgradedCount += 1;

      await dispatchLifecycleNotification({
        userId: subscriber.id,
        eventType: 'PROGRESS_NUDGE',
        idempotencyKey: `SUB_EXPIRED:${subscriber.id}:${dateKey}`,
        subject: `Your Tool School ${subscriber.planTier} AI Plan has expired`,
        textBody: `Hi ${subscriber.name},\n\nYour Tool School ${subscriber.planTier} subscription reached the end of its billing cycle and your account has moved back to the Free tier. Your enrolled courses and certificates remain accessible forever.\n\nRenew anytime from your Billing Portal.`,
        actionUrl: billingUrl,
        actionLabel: 'Renew AI Plan',
        templateParams: [subscriber.name, `${subscriber.planTier} Plan`, billingUrl]
      });
      return;
    }

    if (expiresMs - now.getTime() <= renewalWindowMs) {
      const daysLeft = Math.max(1, Math.ceil((expiresMs - now.getTime()) / (24 * 60 * 60 * 1000)));
      const results = await dispatchLifecycleNotification({
        userId: subscriber.id,
        eventType: 'PROGRESS_NUDGE',
        idempotencyKey: `SUB_RENEWAL_REMINDER:${subscriber.id}:${expiresMs}`,
        subject: `Your Tool School ${subscriber.planTier} Plan expires in ${daysLeft} day(s)`,
        textBody: `Hi ${subscriber.name},\n\nYour Tool School ${subscriber.planTier} (${subscriber.planBillingCycle}) pass expires in ${daysLeft} day(s). Tool School plans are manual and never auto-charge — renew from your Billing Portal if you want to keep your expanded AI Tutor quotas uninterrupted.`,
        actionUrl: billingUrl,
        actionLabel: 'Manage Subscription',
        templateParams: [subscriber.name, `${subscriber.planTier} Plan`, billingUrl]
      });

      if (results.some((item) => !item.deduplicated && item.status !== 'SKIPPED')) {
        renewalRemindersSent += 1;
      }
    }
  };

  for (let i = 0; i < paidSubscribers.length; i += SUBSCRIPTION_BATCH_SIZE) {
    const batch = paidSubscribers.slice(i, i + SUBSCRIPTION_BATCH_SIZE);
    await Promise.allSettled(batch.map((subscriber) => processSubscriber(subscriber)));
  }

  nudgeLogger.info(
    {
      scannedSubscribers: paidSubscribers.length,
      downgradedCount,
      renewalRemindersSent
    },
    'subscription_lifecycle_sweep_completed'
  );

  return {
    scannedSubscribers: paidSubscribers.length,
    downgradedCount,
    renewalRemindersSent
  };
}

export function createSubscriptionLifecycleWorker(): Worker<SubscriptionLifecycleJobData> {
  const worker = new Worker<SubscriptionLifecycleJobData>(
    SUBSCRIPTION_LIFECYCLE_QUEUE_NAME,
    async (job: Job<SubscriptionLifecycleJobData>) => {
      const now = job.data.nowIso ? new Date(job.data.nowIso) : new Date();
      await runSubscriptionLifecycleSweep(now);
    },
    {
      connection: bullMqConnection,
      concurrency: 1
    }
  );

  worker.on('failed', (job, error) => {
    nudgeLogger.error({ jobId: job?.id, err: error }, 'subscription_lifecycle_job_failed');
    captureApiException(error, { jobId: job?.id });
  });

  worker.on('ready', () => {
    nudgeLogger.info(
      { queue: SUBSCRIPTION_LIFECYCLE_QUEUE_NAME },
      'subscription_lifecycle_worker_ready'
    );
  });

  return worker;
}
