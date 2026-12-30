import {
  aiUsageLogs,
  chapters,
  courseLabs,
  courses,
  creatorPayoutLedger,
  creatorPayoutRequests,
  enrollments,
  labSubmissions,
  orders,
  users
} from '@tool-school/db';
import { AppError, createPayoutRequestSchema } from '@tool-school/shared';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../../lib/db';
import { parseJsonBody } from '../../lib/validation';
import { getAuthenticatedUser } from '../../middleware/auth';
import type { AppBindings } from '../../types';

export const studioAnalyticsRoutes = new Hono<AppBindings>({ strict: false });

studioAnalyticsRoutes.get('/analytics', async (c) => {
  const user = getAuthenticatedUser(c);
  const ownedCourses = await db
    .select({ id: courses.id, title: courses.title, slug: courses.slug })
    .from(courses)
    .where(user.role === 'ADMIN' ? undefined : eq(courses.creatorId, user.id));

  const courseIds = ownedCourses.map((item) => item.id);

  if (courseIds.length === 0) {
    return c.json({
      summary: {
        grossSalesIdr: 0,
        platformFeeIdr: 0,
        netEarningsIdr: 0,
        activeEnrollments: 0,
        publishedCourses: 0
      },
      qualityScorecard: {
        passRatePercent: null,
        avgReviewLatencyHours: null,
        overdueSubmissionsCount: 0,
        totalReviewedSubmissions: 0,
        pendingReviewCount: 0
      },
      topAskedChapters: []
    });
  }

  const slaCutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const ledgerCondition =
    user.role === 'ADMIN'
      ? eq(orders.status, 'PAID')
      : and(eq(creatorPayoutLedger.creatorId, user.id), eq(orders.status, 'PAID'));

  const [ledgerRows, enrollmentRows, publishedRows, topAskedChapters, labReviewRows] =
    await Promise.all([
      db
        .select({
          grossSalesIdr: sql<number>`coalesce(sum(${creatorPayoutLedger.grossIdr}), 0)::int`,
          platformFeeIdr: sql<number>`coalesce(sum(${creatorPayoutLedger.platformFeeIdr}), 0)::int`,
          netEarningsIdr: sql<number>`coalesce(sum(${creatorPayoutLedger.netIdr}), 0)::int`
        })
        .from(creatorPayoutLedger)
        .innerJoin(orders, eq(creatorPayoutLedger.orderId, orders.id))
        .where(ledgerCondition),
      db
        .select({
          activeEnrollments: sql<number>`count(*)::int`
        })
        .from(enrollments)
        .where(and(inArray(enrollments.courseId, courseIds), eq(enrollments.status, 'ACTIVE'))),
      db
        .select({
          publishedCourses: sql<number>`count(*)::int`
        })
        .from(courses)
        .where(and(inArray(courses.id, courseIds), eq(courses.status, 'PUBLISHED'))),
      db
        .select({
          chapterId: chapters.id,
          chapterTitle: chapters.title,
          courseTitle: courses.title,
          questionCount: sql<number>`count(${aiUsageLogs.id})::int`
        })
        .from(aiUsageLogs)
        .innerJoin(chapters, eq(aiUsageLogs.chapterId, chapters.id))
        .innerJoin(courses, eq(aiUsageLogs.courseId, courses.id))
        .where(inArray(aiUsageLogs.courseId, courseIds))
        .groupBy(chapters.id, chapters.title, courses.title)
        .orderBy(desc(sql`count(${aiUsageLogs.id})`))
        .limit(5),
      db
        .select({
          status: labSubmissions.status,
          submittedAt: labSubmissions.submittedAt,
          reviewedAt: labSubmissions.reviewedAt
        })
        .from(labSubmissions)
        .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
        .where(inArray(courseLabs.courseId, courseIds))
    ]);

  let passedCount = 0;
  let reviewedCount = 0;
  let pendingReviewCount = 0;
  let overdueSubmissionsCount = 0;
  let totalLatencyHours = 0;
  let latencySamples = 0;

  for (const row of labReviewRows) {
    if (row.status === 'SUBMITTED') {
      pendingReviewCount += 1;
      if (new Date(row.submittedAt).getTime() < slaCutoff.getTime()) {
        overdueSubmissionsCount += 1;
      }
    } else {
      reviewedCount += 1;
      if (row.status === 'PASSED') {
        passedCount += 1;
      }
      if (row.reviewedAt) {
        const diffHours = Math.max(
          0,
          (new Date(row.reviewedAt).getTime() - new Date(row.submittedAt).getTime()) /
            (60 * 60 * 1000)
        );
        totalLatencyHours += diffHours;
        latencySamples += 1;
      }
    }
  }

  return c.json({
    summary: {
      grossSalesIdr: ledgerRows[0]?.grossSalesIdr ?? 0,
      platformFeeIdr: ledgerRows[0]?.platformFeeIdr ?? 0,
      netEarningsIdr: ledgerRows[0]?.netEarningsIdr ?? 0,
      activeEnrollments: enrollmentRows[0]?.activeEnrollments ?? 0,
      publishedCourses: publishedRows[0]?.publishedCourses ?? 0
    },
    qualityScorecard: {
      passRatePercent:
        reviewedCount === 0 ? null : Math.round((passedCount / reviewedCount) * 100),
      avgReviewLatencyHours:
        latencySamples === 0
          ? null
          : Number((totalLatencyHours / latencySamples).toFixed(1)),
      overdueSubmissionsCount,
      totalReviewedSubmissions: reviewedCount,
      pendingReviewCount
    },
    topAskedChapters
  });
});

studioAnalyticsRoutes.get('/pending-labs', async (c) => {
  const user = getAuthenticatedUser(c);
  const whereClause =
    user.role === 'ADMIN'
      ? eq(labSubmissions.status, 'SUBMITTED')
      : and(eq(courses.creatorId, user.id), eq(labSubmissions.status, 'SUBMITTED'));

  const rows = await db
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
      submittedAt: labSubmissions.submittedAt
    })
    .from(labSubmissions)
    .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
    .innerJoin(courses, eq(courseLabs.courseId, courses.id))
    .innerJoin(users, eq(labSubmissions.userId, users.id))
    .where(whereClause)
    .orderBy(asc(labSubmissions.submittedAt))
    .limit(50);

  const nowMs = Date.now();
  return c.json({
    items: rows.map((row) => {
      const hoursElapsed = Math.round(
        (nowMs - new Date(row.submittedAt).getTime()) / (60 * 60 * 1000)
      );
      return {
        ...row,
        hoursElapsed,
        isOverdue: hoursElapsed >= 48
      };
    })
  });
});

studioAnalyticsRoutes.get('/payouts', async (c) => {
  const user = getAuthenticatedUser(c);

  const rows = await db
    .select({
      id: creatorPayoutLedger.id,
      orderId: creatorPayoutLedger.orderId,
      courseTitle: courses.title,
      courseSlug: courses.slug,
      grossIdr: creatorPayoutLedger.grossIdr,
      platformFeeIdr: creatorPayoutLedger.platformFeeIdr,
      netIdr: creatorPayoutLedger.netIdr,
      orderStatus: orders.status,
      promoCode: orders.promoCode,
      createdAt: creatorPayoutLedger.createdAt
    })
    .from(creatorPayoutLedger)
    .innerJoin(orders, eq(creatorPayoutLedger.orderId, orders.id))
    .leftJoin(courses, eq(orders.courseId, courses.id))
    .where(user.role === 'ADMIN' ? undefined : eq(creatorPayoutLedger.creatorId, user.id))
    .orderBy(desc(creatorPayoutLedger.createdAt))
    .limit(100);

  return c.json({ items: rows });
});

studioAnalyticsRoutes.get('/payout-requests', async (c) => {
  const user = getAuthenticatedUser(c);

  const [ledgerRows, committedRows, requestRows] = await Promise.all([
    db
      .select({
        totalNetIdr: sql<number>`coalesce(sum(${creatorPayoutLedger.netIdr}), 0)::int`
      })
      .from(creatorPayoutLedger)
      .innerJoin(orders, eq(creatorPayoutLedger.orderId, orders.id))
      .where(and(eq(creatorPayoutLedger.creatorId, user.id), eq(orders.status, 'PAID'))),
    db
      .select({
        totalCommittedIdr: sql<number>`coalesce(sum(${creatorPayoutRequests.amountIdr}), 0)::int`
      })
      .from(creatorPayoutRequests)
      .where(
        and(
          eq(creatorPayoutRequests.creatorId, user.id),
          inArray(creatorPayoutRequests.status, ['PENDING', 'APPROVED', 'PAID'])
        )
      ),
    db
      .select()
      .from(creatorPayoutRequests)
      .where(eq(creatorPayoutRequests.creatorId, user.id))
      .orderBy(desc(creatorPayoutRequests.createdAt))
      .limit(50)
  ]);

  const totalEarnedIdr = ledgerRows[0]?.totalNetIdr ?? 0;
  const reservedOrPaidIdr = committedRows[0]?.totalCommittedIdr ?? 0;
  const availableBalanceIdr = Math.max(0, totalEarnedIdr - reservedOrPaidIdr);

  return c.json({
    summary: {
      totalEarnedIdr,
      reservedOrPaidIdr,
      availableBalanceIdr
    },
    items: requestRows
  });
});

studioAnalyticsRoutes.post('/payout-requests', async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, createPayoutRequestSchema);

  const created = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM users WHERE id = ${user.id}::uuid FOR UPDATE`);

    const [ledgerRows, committedRows] = await Promise.all([
      tx
        .select({
          totalNetIdr: sql<number>`coalesce(sum(${creatorPayoutLedger.netIdr}), 0)::int`
        })
        .from(creatorPayoutLedger)
        .innerJoin(orders, eq(creatorPayoutLedger.orderId, orders.id))
        .where(and(eq(creatorPayoutLedger.creatorId, user.id), eq(orders.status, 'PAID'))),
      tx
        .select({
          totalCommittedIdr: sql<number>`coalesce(sum(${creatorPayoutRequests.amountIdr}), 0)::int`
        })
        .from(creatorPayoutRequests)
        .where(
          and(
            eq(creatorPayoutRequests.creatorId, user.id),
            inArray(creatorPayoutRequests.status, ['PENDING', 'APPROVED', 'PAID'])
          )
        )
    ]);

    const availableBalanceIdr =
      (ledgerRows[0]?.totalNetIdr ?? 0) - (committedRows[0]?.totalCommittedIdr ?? 0);

    if (body.amountIdr > availableBalanceIdr) {
      throw new AppError(
        'CONFLICT',
        409,
        `Requested amount exceeds available balance (Rp ${Math.max(0, availableBalanceIdr).toLocaleString('id-ID')})`
      );
    }

    const inserted = await tx
      .insert(creatorPayoutRequests)
      .values({
        creatorId: user.id,
        amountIdr: body.amountIdr,
        bankName: body.bankName,
        accountNumber: body.accountNumber,
        accountHolder: body.accountHolder,
        status: 'PENDING'
      })
      .returning();

    return inserted[0];
  });

  if (!created) {
    throw new AppError('INTERNAL_ERROR', 500, 'Failed to submit payout request');
  }

  return c.json({ payoutRequest: created }, 201);
});
