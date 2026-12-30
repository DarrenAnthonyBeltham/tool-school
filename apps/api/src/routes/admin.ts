import { timingSafeEqual } from 'node:crypto';
import {
  adminRagReindexSchema,
  AppError,
  auditLogQuerySchema,
  createPromoCodeSchema,
  moderateCourseReviewSchema,
  processPayoutRequestSchema,
  reviewLabSubmissionSchema,
  togglePromoCodeSchema,
  updateUserRoleSchema
} from '@tool-school/shared';
import { and, desc, eq, gte, ilike, isNotNull, lt, or, sql } from 'drizzle-orm';
import { Hono, type MiddlewareHandler } from 'hono';
import { env } from '../env';
import { recordAuditLog } from '../lib/audit';
import { db } from '../lib/db';
import { enqueueLifecycleNotification } from '../lib/notifications';
import { enqueueChapterIndexJob } from '../lib/queue';
import { extractClientIp } from '../lib/rate-limit';
import { parseJsonBody, parseQueryParams, parseUuidParam } from '../lib/validation';
import { getAuthenticatedUser, requireRole } from '../middleware/auth';
import type { AppBindings } from '../types';
import {
  analyticsEvents,
  auditLogs,
  chapters,
  courseLabs,
  courseReviews,
  courses,
  creatorPayoutRequests,
  labSubmissions,
  promoCodes,
  users
} from '@tool-school/db';

export const adminRoutes = new Hono<AppBindings>();

const LAB_REVIEW_SLA_HOURS = 48;

function hasValidReindexSecret(provided: string | undefined): boolean {
  const expected = env.RAG_REINDEX_SECRET;
  if (!expected || !provided) {
    return false;
  }
  const providedBuf = Buffer.from(provided);
  const expectedBuf = Buffer.from(expected);
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

const requireAdminOrReindexSecret: MiddlewareHandler<AppBindings> = async (c, next) => {
  if (hasValidReindexSecret(c.req.header('x-reindex-secret'))) {
    await next();
    return;
  }

  const user = c.get('user');
  if (!user) {
    throw new AppError(
      'UNAUTHORIZED',
      401,
      'Authentication is required to access this resource'
    );
  }
  if (user.role !== 'ADMIN') {
    throw new AppError(
      'FORBIDDEN',
      403,
      'You do not have permission to perform this action'
    );
  }
  await next();
};

adminRoutes.post('/rag/reindex', requireAdminOrReindexSecret, async (c) => {
  const body = await parseJsonBody(c, adminRagReindexSchema);
  const conditions = [];

  if (body.courseId) {
    conditions.push(eq(chapters.courseId, body.courseId));
  }
  if (body.chapterId) {
    conditions.push(eq(chapters.id, body.chapterId));
  }

  const baseQuery = db
    .select({
      chapterId: chapters.id,
      courseId: chapters.courseId,
      courseSlug: courses.slug
    })
    .from(chapters)
    .innerJoin(courses, eq(chapters.courseId, courses.id));

  const targets =
    conditions.length > 0 ? await baseQuery.where(and(...conditions)) : await baseQuery;

  if ((body.courseId || body.chapterId) && targets.length === 0) {
    throw new AppError('NOT_FOUND', 404, 'No matching chapters found to reindex');
  }

  const jobIds = await Promise.all(
    targets.map((target) =>
      enqueueChapterIndexJob({
        courseId: target.courseId,
        chapterId: target.chapterId,
        courseSlug: target.courseSlug,
        force: body.force
      })
    )
  );

  await recordAuditLog({
    actorId: c.get('user')?.id ?? null,
    action: 'RAG_REINDEX_TRIGGERED',
    targetType: body.chapterId ? 'chapter' : body.courseId ? 'course' : 'catalog',
    targetId: body.chapterId ?? body.courseId ?? null,
    metadata: { enqueuedCount: jobIds.length, force: body.force },
    ipAddress: extractClientIp(c.req.raw.headers)
  });

  return c.json(
    {
      enqueuedCount: jobIds.length,
      jobIds,
      force: body.force
    },
    202
  );
});

adminRoutes.use('*', requireRole(['ADMIN']));

adminRoutes.get('/moderation/labs', async (c) => {
  const limitRaw = Number.parseInt(c.req.query('limit') ?? '25', 10);
  const offsetRaw = Number.parseInt(c.req.query('offset') ?? '0', 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 100) : 25;
  const offset = Number.isFinite(offsetRaw) ? Math.max(offsetRaw, 0) : 0;
  const includeAllPending = c.req.query('allPending') === 'true';

  const slaCutoff = new Date(Date.now() - LAB_REVIEW_SLA_HOURS * 60 * 60 * 1000);
  const whereClause = includeAllPending
    ? or(eq(labSubmissions.status, 'SUBMITTED'), isNotNull(labSubmissions.appealedAt))
    : or(
        isNotNull(labSubmissions.appealedAt),
        and(eq(labSubmissions.status, 'SUBMITTED'), lt(labSubmissions.submittedAt, slaCutoff))
      );

  const [rows, countRows] = await Promise.all([
    db
      .select({
        id: labSubmissions.id,
        labId: labSubmissions.labId,
        labTitle: courseLabs.title,
        courseId: courses.id,
        courseSlug: courses.slug,
        courseTitle: courses.title,
        studentName: users.name,
        studentEmail: users.email,
        repoUrl: labSubmissions.repoUrl,
        liveUrl: labSubmissions.liveUrl,
        notes: labSubmissions.notes,
        status: labSubmissions.status,
        reviewerFeedback: labSubmissions.reviewerFeedback,
        appealReason: labSubmissions.appealReason,
        appealedAt: labSubmissions.appealedAt,
        appealCount: labSubmissions.appealCount,
        submittedAt: labSubmissions.submittedAt,
        reviewedAt: labSubmissions.reviewedAt
      })
      .from(labSubmissions)
      .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
      .innerJoin(courses, eq(courseLabs.courseId, courses.id))
      .innerJoin(users, eq(labSubmissions.userId, users.id))
      .where(whereClause)
      .orderBy(desc(labSubmissions.appealedAt), labSubmissions.submittedAt)
      .limit(limit)
      .offset(offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(labSubmissions)
      .where(whereClause)
  ]);

  const nowMs = Date.now();
  const total = countRows[0]?.total ?? 0;

  return c.json({
    slaHours: LAB_REVIEW_SLA_HOURS,
    items: rows.map((row) => {
      const hoursElapsed = Math.round(
        (nowMs - new Date(row.submittedAt).getTime()) / (60 * 60 * 1000)
      );
      return {
        ...row,
        hoursElapsed,
        isOverdue: row.status === 'SUBMITTED' && hoursElapsed >= LAB_REVIEW_SLA_HOURS
      };
    }),
    pagination: {
      limit,
      offset,
      total,
      hasMore: offset + rows.length < total
    }
  });
});

adminRoutes.patch('/moderation/labs/:submissionId', async (c) => {
  const submissionId = parseUuidParam(c.req.param('submissionId'), 'submissionId');
  const body = await parseJsonBody(c, reviewLabSubmissionSchema);

  const rows = await db
    .select({
      submission: labSubmissions,
      labTitle: courseLabs.title,
      courseTitle: courses.title,
      courseSlug: courses.slug,
      studentName: users.name
    })
    .from(labSubmissions)
    .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
    .innerJoin(courses, eq(courseLabs.courseId, courses.id))
    .innerJoin(users, eq(labSubmissions.userId, users.id))
    .where(eq(labSubmissions.id, submissionId))
    .limit(1);

  const record = rows[0];
  if (!record) {
    throw new AppError('NOT_FOUND', 404, 'Lab submission not found');
  }

  const reviewedAt = new Date();
  const feedback =
    body.reviewerFeedback?.trim() ||
    (body.status === 'PASSED'
      ? 'Approved via Tool School Admin Moderation override.'
      : 'Reviewed by Tool School Admin Moderation; please address feedback and resubmit.');

  const updated = await db
    .update(labSubmissions)
    .set({
      status: body.status,
      reviewerFeedback: feedback,
      appealReason: null,
      appealedAt: null,
      reviewedAt
    })
    .where(eq(labSubmissions.id, submissionId))
    .returning();

  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  const learnUrl = `${appUrl}/learn/${record.courseSlug}`;
  await enqueueLifecycleNotification({
    userId: record.submission.userId,
    eventType: body.status === 'PASSED' ? 'LAB_COMPLETED' : 'PROGRESS_NUDGE',
    idempotencyKey: `ADMIN_LAB_REVIEW:${record.submission.id}:${reviewedAt.getTime()}`,
    subject:
      body.status === 'PASSED'
        ? `Lab Verified (Admin Review): ${record.labTitle}`
        : `Lab Revision Requested (Admin Review): ${record.labTitle}`,
    textBody: `Hi ${record.studentName}, Tool School Moderation reviewed your lab submission for "${record.labTitle}" in ${record.courseTitle}.\n\nDecision: ${body.status}\nFeedback: ${feedback}`,
    actionUrl: learnUrl,
    actionLabel: 'Open Course Lab',
    templateParams: [record.studentName, record.labTitle, learnUrl]
  });

  await recordAuditLog({
    actorId: c.get('user')?.id ?? null,
    action: 'LAB_ADMIN_OVERRIDE',
    targetType: 'lab_submission',
    targetId: submissionId,
    metadata: { status: body.status, labTitle: record.labTitle },
    ipAddress: extractClientIp(c.req.raw.headers)
  });

  return c.json({ submission: updated[0] });
});

adminRoutes.get('/moderation/reviews', async (c) => {
  const rows = await db
    .select({
      id: courseReviews.id,
      courseSlug: courses.slug,
      courseTitle: courses.title,
      authorName: users.name,
      rating: courseReviews.rating,
      headline: courseReviews.headline,
      body: courseReviews.body,
      reportCount: courseReviews.reportCount,
      isHidden: courseReviews.isHidden,
      updatedAt: courseReviews.updatedAt
    })
    .from(courseReviews)
    .innerJoin(courses, eq(courseReviews.courseId, courses.id))
    .innerJoin(users, eq(courseReviews.userId, users.id))
    .where(or(sql`${courseReviews.reportCount} > 0`, eq(courseReviews.isHidden, true)))
    .orderBy(desc(courseReviews.reportCount), desc(courseReviews.updatedAt))
    .limit(50);

  return c.json({ items: rows });
});

adminRoutes.patch('/moderation/reviews/:reviewId', async (c) => {
  const reviewId = parseUuidParam(c.req.param('reviewId'), 'reviewId');
  const body = await parseJsonBody(c, moderateCourseReviewSchema);

  const updated = await db
    .update(courseReviews)
    .set({ isHidden: body.isHidden, updatedAt: new Date() })
    .where(eq(courseReviews.id, reviewId))
    .returning({
      id: courseReviews.id,
      isHidden: courseReviews.isHidden,
      reportCount: courseReviews.reportCount
    });

  if (!updated[0]) {
    throw new AppError('NOT_FOUND', 404, 'Review not found');
  }

  await recordAuditLog({
    actorId: c.get('user')?.id ?? null,
    action: 'REVIEW_MODERATED',
    targetType: 'course_review',
    targetId: reviewId,
    metadata: { isHidden: body.isHidden },
    ipAddress: extractClientIp(c.req.raw.headers)
  });

  return c.json({ review: updated[0] });
});

adminRoutes.get('/analytics/funnel', async (c) => {
  const daysRaw = Number.parseInt(c.req.query('days') ?? '30', 10);
  const days = Number.isFinite(daysRaw) ? Math.min(Math.max(daysRaw, 1), 365) : 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const rows = await db
    .select({
      eventName: analyticsEvents.eventName,
      count: sql<number>`count(*)::int`,
      uniqueUsers: sql<number>`count(distinct coalesce(${analyticsEvents.userId}::text, ${analyticsEvents.sessionKey}))::int`
    })
    .from(analyticsEvents)
    .where(gte(analyticsEvents.createdAt, since))
    .groupBy(analyticsEvents.eventName);

  const counts: Record<string, { count: number; uniqueUsers: number }> = {};
  for (const row of rows) {
    counts[row.eventName] = {
      count: row.count,
      uniqueUsers: row.uniqueUsers
    };
  }

  return c.json({
    windowDays: days,
    since: since.toISOString(),
    events: counts
  });
});

adminRoutes.get('/users', async (c) => {
  const q = c.req.query('q')?.trim();
  const limitRaw = Number.parseInt(c.req.query('limit') ?? '30', 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 100) : 30;

  const whereClause = q
    ? or(
        ilike(users.name, `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`),
        ilike(users.email, `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`)
      )
    : undefined;

  const items = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      planTier: users.planTier,
      createdAt: users.createdAt
    })
    .from(users)
    .where(whereClause)
    .orderBy(desc(users.createdAt))
    .limit(limit);

  return c.json({ items });
});

adminRoutes.patch('/users/:userId/role', async (c) => {
  const actor = getAuthenticatedUser(c);
  const userId = parseUuidParam(c.req.param('userId'), 'userId');
  const body = await parseJsonBody(c, updateUserRoleSchema);

  if (actor.id === userId && body.role !== 'ADMIN') {
    throw new AppError('CONFLICT', 409, 'You cannot remove your own ADMIN role');
  }

  const updated = await db
    .update(users)
    .set({ role: body.role, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      planTier: users.planTier
    });

  if (!updated[0]) {
    throw new AppError('NOT_FOUND', 404, 'User not found');
  }

  await recordAuditLog({
    actorId: actor.id,
    action: 'USER_ROLE_UPDATED',
    targetType: 'user',
    targetId: userId,
    metadata: { nextRole: body.role, email: updated[0].email },
    ipAddress: extractClientIp(c.req.raw.headers)
  });

  return c.json({ user: updated[0] });
});

adminRoutes.get('/promos', async (c) => {
  const items = await db
    .select()
    .from(promoCodes)
    .orderBy(desc(promoCodes.createdAt))
    .limit(100);

  return c.json({ items });
});

adminRoutes.post('/promos', async (c) => {
  const body = await parseJsonBody(c, createPromoCodeSchema);

  const inserted = await db
    .insert(promoCodes)
    .values({
      code: body.code,
      discountType: body.discountType,
      discountValue: body.discountValue,
      maxUses: body.maxUses ?? null,
      minAmountIdr: body.minAmountIdr,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      isActive: true
    })
    .onConflictDoNothing({ target: promoCodes.code })
    .returning();

  if (!inserted[0]) {
    throw new AppError('CONFLICT', 409, `Promo code ${body.code} already exists`);
  }

  await recordAuditLog({
    actorId: c.get('user')?.id ?? null,
    action: 'PROMO_CREATED',
    targetType: 'promo_code',
    targetId: inserted[0].id,
    metadata: {
      code: inserted[0].code,
      discountType: inserted[0].discountType,
      discountValue: inserted[0].discountValue
    },
    ipAddress: extractClientIp(c.req.raw.headers)
  });

  return c.json({ promo: inserted[0] }, 201);
});

adminRoutes.patch('/promos/:promoId', async (c) => {
  const promoId = parseUuidParam(c.req.param('promoId'), 'promoId');
  const body = await parseJsonBody(c, togglePromoCodeSchema);

  const updated = await db
    .update(promoCodes)
    .set({ isActive: body.isActive })
    .where(eq(promoCodes.id, promoId))
    .returning();

  if (!updated[0]) {
    throw new AppError('NOT_FOUND', 404, 'Promo code not found');
  }

  await recordAuditLog({
    actorId: c.get('user')?.id ?? null,
    action: 'PROMO_TOGGLED',
    targetType: 'promo_code',
    targetId: promoId,
    metadata: { code: updated[0].code, isActive: body.isActive },
    ipAddress: extractClientIp(c.req.raw.headers)
  });

  return c.json({ promo: updated[0] });
});

adminRoutes.get('/audit-logs', async (c) => {
  const query = parseQueryParams(c, auditLogQuerySchema);
  const whereClause = query.action ? eq(auditLogs.action, query.action) : undefined;

  const rows = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      targetType: auditLogs.targetType,
      targetId: auditLogs.targetId,
      metadataJson: auditLogs.metadataJson,
      ipAddress: auditLogs.ipAddress,
      createdAt: auditLogs.createdAt,
      actorName: users.name,
      actorEmail: users.email
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.actorId, users.id))
    .where(whereClause)
    .orderBy(desc(auditLogs.createdAt))
    .limit(query.limit)
    .offset(query.offset);

  return c.json({ items: rows });
});

adminRoutes.get('/payout-requests', async (c) => {
  const rows = await db
    .select({
      id: creatorPayoutRequests.id,
      creatorId: creatorPayoutRequests.creatorId,
      creatorName: users.name,
      creatorEmail: users.email,
      amountIdr: creatorPayoutRequests.amountIdr,
      bankName: creatorPayoutRequests.bankName,
      accountNumber: creatorPayoutRequests.accountNumber,
      accountHolder: creatorPayoutRequests.accountHolder,
      status: creatorPayoutRequests.status,
      adminNote: creatorPayoutRequests.adminNote,
      createdAt: creatorPayoutRequests.createdAt,
      processedAt: creatorPayoutRequests.processedAt
    })
    .from(creatorPayoutRequests)
    .innerJoin(users, eq(creatorPayoutRequests.creatorId, users.id))
    .orderBy(desc(creatorPayoutRequests.createdAt))
    .limit(100);

  return c.json({ items: rows });
});

const ALLOWED_PAYOUT_TRANSITIONS: Record<string, ReadonlySet<string>> = {
  PENDING: new Set(['APPROVED', 'PAID', 'REJECTED']),
  APPROVED: new Set(['PAID', 'REJECTED']),
  PAID: new Set(),
  REJECTED: new Set()
};

adminRoutes.patch('/payout-requests/:requestId', async (c) => {
  const actor = getAuthenticatedUser(c);
  const requestId = parseUuidParam(c.req.param('requestId'), 'requestId');
  const body = await parseJsonBody(c, processPayoutRequestSchema);

  const now = new Date();
  const { record, previousStatus } = await db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(creatorPayoutRequests)
      .where(eq(creatorPayoutRequests.id, requestId))
      .for('update')
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new AppError('NOT_FOUND', 404, 'Payout request not found');
    }

    if (existing.status === body.status) {
      throw new AppError(
        'CONFLICT',
        409,
        `Payout request is already marked as ${existing.status}`
      );
    }

    const allowedNext = ALLOWED_PAYOUT_TRANSITIONS[existing.status] ?? new Set<string>();
    if (!allowedNext.has(body.status)) {
      throw new AppError(
        'CONFLICT',
        409,
        `Cannot transition payout request from ${existing.status} to ${body.status}`
      );
    }

    const updated = await tx
      .update(creatorPayoutRequests)
      .set({
        status: body.status,
        adminNote: body.adminNote?.trim() || null,
        processedBy: actor.id,
        processedAt: now
      })
      .where(eq(creatorPayoutRequests.id, requestId))
      .returning();

    const updatedRecord = updated[0];
    if (!updatedRecord) {
      throw new AppError('NOT_FOUND', 404, 'Payout request not found');
    }

    return { record: updatedRecord, previousStatus: existing.status };
  });

  await recordAuditLog({
    actorId: actor.id,
    action: 'PAYOUT_REQUEST_PROCESSED',
    targetType: 'creator_payout_request',
    targetId: record.id,
    metadata: {
      previousStatus,
      status: record.status,
      amountIdr: record.amountIdr,
      creatorId: record.creatorId
    },
    ipAddress: extractClientIp(c.req.raw.headers)
  });

  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  await enqueueLifecycleNotification({
    userId: record.creatorId,
    eventType: 'PROGRESS_NUDGE',
    idempotencyKey: `PAYOUT_${record.status}:${record.id}:${now.getTime()}`,
    subject: `Creator Payout ${record.status}: Rp ${record.amountIdr.toLocaleString('id-ID')}`,
    textBody: `Your creator payout request for Rp ${record.amountIdr.toLocaleString('id-ID')} (${record.bankName}) has been marked as ${record.status}.${record.adminNote ? `\n\nNote: ${record.adminNote}` : ''}`,
    actionUrl: `${appUrl}/studio`,
    actionLabel: 'Open Creator Studio',
    templateParams: [record.accountHolder, record.status, `${appUrl}/studio`]
  });

  return c.json({ payoutRequest: record });
});
