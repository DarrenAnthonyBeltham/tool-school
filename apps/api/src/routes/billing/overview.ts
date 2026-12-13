import {
  aiUsageLogs,
  certificates,
  chapterProgress,
  chapters,
  courseLabs,
  courses,
  enrollments,
  labSubmissions,
  orders,
  users
} from '@tool-school/db';
import {
  AppError,
  calculateOrderFees,
  changeSubscriptionSchema,
  formatSubscriptionOrderLabel,
  getOrderTypeForPlanTier
} from '@tool-school/shared';
import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../../env';
import { db } from '../../lib/db';
import { getPaymentProvider } from '../../lib/payments';
import {
  getApiPlanCatalog,
  getApiPlanComparisonRows,
  getApiPlanDefinition,
  getApiPlanPriceIdr
} from '../../lib/plans';
import { invalidateUserBillingCaches } from '../../lib/redis';
import { parseJsonBody } from '../../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../../middleware/auth';
import { failOrExpirePendingOrderInTx } from '../../services/order-settlement';
import type { AppBindings } from '../../types';

export const billingOverviewRoutes = new Hono<AppBindings>();

function getMonthRangeUtc(now = new Date()): { start: Date; nextReset: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  const nextReset = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0)
  );
  return { start, nextReset };
}

billingOverviewRoutes.get('/plans', async (c) => {
  return c.json({
    plans: getApiPlanCatalog(),
    comparisonRows: getApiPlanComparisonRows()
  });
});

billingOverviewRoutes.get('/overview', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const { start, nextReset } = getMonthRangeUtc();

  const [freshUserRows, ownedCourses, orderHistory, usageRows] = await Promise.all([
    db
      .select({
        planTier: users.planTier,
        planBillingCycle: users.planBillingCycle,
        planExpiresAt: users.planExpiresAt
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1),
    db
      .select({
        enrollmentId: enrollments.id,
        enrolledAt: enrollments.enrolledAt,
        courseId: courses.id,
        courseSlug: courses.slug,
        courseTitle: courses.title,
        category: courses.category,
        level: courses.level
      })
      .from(enrollments)
      .innerJoin(courses, eq(enrollments.courseId, courses.id))
      .where(and(eq(enrollments.userId, user.id), eq(enrollments.status, 'ACTIVE')))
      .orderBy(desc(enrollments.enrolledAt)),
    db
      .select({
        id: orders.id,
        orderType: orders.orderType,
        courseId: orders.courseId,
        courseTitle: courses.title,
        courseSlug: courses.slug,
        targetPlanTier: orders.targetPlanTier,
        billingCycle: orders.billingCycle,
        amountIdr: orders.amountIdr,
        discountIdr: orders.discountIdr,
        promoCode: orders.promoCode,
        platformFeeIdr: orders.platformFeeIdr,
        creatorNetIdr: orders.creatorNetIdr,
        status: orders.status,
        provider: orders.provider,
        providerRef: orders.providerRef,
        createdAt: orders.createdAt,
        paidAt: orders.paidAt
      })
      .from(orders)
      .leftJoin(courses, eq(orders.courseId, courses.id))
      .where(eq(orders.userId, user.id))
      .orderBy(desc(orders.createdAt)),
    db
      .select({
        messagesUsed: sql<number>`count(*) filter (where ${aiUsageLogs.actionType} = 'TUTOR_CHAT')::int`,
        quizzesUsed: sql<number>`count(*) filter (where ${aiUsageLogs.actionType} = 'AUTO_QUIZ')::int`,
        summariesUsed: sql<number>`count(*) filter (where ${aiUsageLogs.actionType} = 'CHAPTER_SUMMARY')::int`,
        promptTokens: sql<number>`coalesce(sum(${aiUsageLogs.promptTokens}), 0)::int`,
        completionTokens: sql<number>`coalesce(sum(${aiUsageLogs.completionTokens}), 0)::int`
      })
      .from(aiUsageLogs)
      .where(and(eq(aiUsageLogs.userId, user.id), gte(aiUsageLogs.createdAt, start)))
  ]);

  const planTier = freshUserRows[0]?.planTier ?? user.planTier;
  const billingCycle = freshUserRows[0]?.planBillingCycle ?? 'MONTHLY';
  const planExpiresAt = freshUserRows[0]?.planExpiresAt ?? null;
  const plans = getApiPlanCatalog();
  const activePlan = getApiPlanDefinition(planTier);

  const usage = usageRows[0] ?? {
    messagesUsed: 0,
    quizzesUsed: 0,
    summariesUsed: 0,
    promptTokens: 0,
    completionTokens: 0
  };

  const ownedCourseIds = ownedCourses.map((item) => item.courseId);

  const [courseChapterRows, progressRows, labRows, submissionRows, certRows] =
    ownedCourseIds.length > 0
      ? await Promise.all([
          db
            .select({
              id: chapters.id,
              courseId: chapters.courseId,
              slug: chapters.slug,
              position: chapters.position
            })
            .from(chapters)
            .where(inArray(chapters.courseId, ownedCourseIds))
            .orderBy(asc(chapters.position)),
          db
            .select({
              chapterId: chapterProgress.chapterId,
              isCompleted: chapterProgress.isCompleted
            })
            .from(chapterProgress)
            .innerJoin(chapters, eq(chapterProgress.chapterId, chapters.id))
            .where(
              and(
                eq(chapterProgress.userId, user.id),
                eq(chapterProgress.isCompleted, true),
                inArray(chapters.courseId, ownedCourseIds)
              )
            ),
          db
            .select({
              id: courseLabs.id,
              courseId: courseLabs.courseId
            })
            .from(courseLabs)
            .where(inArray(courseLabs.courseId, ownedCourseIds)),
          db
            .select({
              labId: labSubmissions.labId,
              status: labSubmissions.status
            })
            .from(labSubmissions)
            .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
            .where(
              and(
                eq(labSubmissions.userId, user.id),
                inArray(courseLabs.courseId, ownedCourseIds)
              )
            ),
          db
            .select({
              courseId: certificates.courseId,
              certificateCode: certificates.certificateCode
            })
            .from(certificates)
            .where(
              and(
                eq(certificates.userId, user.id),
                inArray(certificates.courseId, ownedCourseIds)
              )
            )
        ])
      : [[], [], [], [], []];

  const completedChapterIds = new Set(progressRows.map((row) => row.chapterId));
  const chaptersByCourse = new Map<string, typeof courseChapterRows>();
  for (const ch of courseChapterRows) {
    const list = chaptersByCourse.get(ch.courseId) ?? [];
    list.push(ch);
    chaptersByCourse.set(ch.courseId, list);
  }

  const labsByCourse = new Map<string, typeof labRows>();
  for (const lab of labRows) {
    const list = labsByCourse.get(lab.courseId) ?? [];
    list.push(lab);
    labsByCourse.set(lab.courseId, list);
  }

  const submissionStatusByLabId = new Map(
    submissionRows.map((row) => [row.labId, row.status])
  );
  const certByCourseId = new Map(
    certRows.map((row) => [row.courseId, row.certificateCode])
  );

  const enrichedOwnedCourses = ownedCourses.map((course) => {
    const chList = chaptersByCourse.get(course.courseId) ?? [];
    const completedChapters = chList.filter((row) => completedChapterIds.has(row.id)).length;
    const firstIncomplete = chList.find((row) => !completedChapterIds.has(row.id));

    const courseLabList = labsByCourse.get(course.courseId) ?? [];
    let passedLabs = 0;
    let pendingReviewLabs = 0;
    let needsRevisionLabs = 0;
    for (const lab of courseLabList) {
      const status = submissionStatusByLabId.get(lab.id);
      if (status === 'PASSED') {
        passedLabs += 1;
      } else if (status === 'SUBMITTED') {
        pendingReviewLabs += 1;
      } else if (status === 'NEEDS_REVISION') {
        needsRevisionLabs += 1;
      }
    }

    return {
      ...course,
      totalChapters: chList.length,
      completedChapters,
      totalLabs: courseLabList.length,
      passedLabs,
      pendingReviewLabs,
      needsRevisionLabs,
      certificateCode: certByCourseId.get(course.courseId) ?? null,
      nextChapterSlug: firstIncomplete?.slug ?? chList[0]?.slug ?? null
    };
  });

  return c.json({
    subscription: {
      planTier,
      billingCycle,
      planExpiresAt: planExpiresAt ? planExpiresAt.toISOString() : null,
      aiProPriceIdr: env.AI_PRO_PRICE_IDR,
      aiMaxPriceIdr: env.AI_MAX_PRICE_IDR,
      activePlan,
      entitlements: activePlan.entitlements,
      plans
    },
    quota: {
      messagesUsed: usage.messagesUsed,
      monthlyMessageLimit: activePlan.entitlements.monthlyMessageLimit,
      quizzesUsed: usage.quizzesUsed,
      monthlyQuizLimit: activePlan.entitlements.monthlyQuizLimit,
      summariesUsed: usage.summariesUsed,
      totalTokensUsed: usage.promptTokens + usage.completionTokens,
      resetsAt: nextReset.toISOString()
    },
    ownedCourses: enrichedOwnedCourses,
    orders: orderHistory
  });
});

billingOverviewRoutes.post('/subscription/change', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, changeSubscriptionSchema);

  const freshUserRows = await db
    .select({
      planTier: users.planTier,
      planBillingCycle: users.planBillingCycle,
      planExpiresAt: users.planExpiresAt
    })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  const currentTier = freshUserRows[0]?.planTier ?? user.planTier;
  const currentCycle = freshUserRows[0]?.planBillingCycle ?? 'MONTHLY';
  const currentExpiresAt = freshUserRows[0]?.planExpiresAt ?? null;

  if (body.targetPlanTier === 'FREE') {
    if (currentTier === 'FREE') {
      throw new AppError('CONFLICT', 409, 'Your account is already on the Starter plan');
    }

    const now = new Date();
    if (!body.immediate && currentExpiresAt && currentExpiresAt.getTime() > now.getTime()) {
      return c.json({
        mode: 'SCHEDULED_END_OF_CYCLE',
        planTier: currentTier,
        billingCycle: currentCycle,
        effectiveAt: currentExpiresAt.toISOString()
      });
    }

    await db
      .update(users)
      .set({
        planTier: 'FREE',
        planBillingCycle: 'MONTHLY',
        planExpiresAt: null,
        updatedAt: now
      })
      .where(eq(users.id, user.id));

    await invalidateUserBillingCaches(user.id, null);

    return c.json({
      mode: 'UPDATED',
      planTier: 'FREE',
      billingCycle: 'MONTHLY'
    });
  }

  const targetCycle = body.billingCycle ?? 'MONTHLY';
  if (currentTier === body.targetPlanTier && currentCycle === targetCycle) {
    throw new AppError(
      'CONFLICT',
      409,
      `Your account is already active on ${formatSubscriptionOrderLabel(getOrderTypeForPlanTier(body.targetPlanTier), body.targetPlanTier, targetCycle)}`
    );
  }

  const provider = getPaymentProvider();
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  const orderType = getOrderTypeForPlanTier(body.targetPlanTier);
  const amountIdr = getApiPlanPriceIdr(body.targetPlanTier, targetCycle);
  const itemName = formatSubscriptionOrderLabel(orderType, body.targetPlanTier, targetCycle);
  const fees = calculateOrderFees(amountIdr, orderType, env.PLATFORM_FEE_PERCENT);

  const insertedRows = await db
    .insert(orders)
    .values({
      userId: user.id,
      courseId: null,
      orderType,
      targetPlanTier: body.targetPlanTier,
      billingCycle: targetCycle,
      amountIdr: fees.amountIdr,
      platformFeeIdr: fees.platformFeeIdr,
      creatorNetIdr: fees.creatorNetIdr,
      status: 'PENDING',
      provider: provider.name
    })
    .returning();

  const order = insertedRows[0];
  if (!order) {
    throw new AppError('INTERNAL_ERROR', 500, 'Failed to create subscription order');
  }

  let session: Awaited<ReturnType<typeof provider.createCheckoutSession>>;
  try {
    session = await provider.createCheckoutSession({
      orderId: order.id,
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      orderType,
      courseId: null,
      targetPlanTier: body.targetPlanTier,
      billingCycle: targetCycle,
      itemName,
      amountIdr: fees.amountIdr,
      successUrl: `${appUrl}/billing?payment=success&orderId=${order.id}`,
      cancelUrl: `${appUrl}/billing`
    });
  } catch (error) {
    await db.transaction(async (tx) => {
      await failOrExpirePendingOrderInTx(tx, {
        orderId: order.id,
        nextStatus: 'FAILED',
        refundPromoUsage: true
      });
    });
    throw error;
  }

  await db
    .update(orders)
    .set({ providerRef: session.providerRef })
    .where(eq(orders.id, order.id));

  return c.json(
    {
      mode: session.mode,
      order: {
        id: order.id,
        orderType: order.orderType,
        targetPlanTier: order.targetPlanTier,
        billingCycle: order.billingCycle,
        amountIdr: order.amountIdr,
        status: order.status,
        provider: order.provider,
        providerRef: session.providerRef
      },
      checkoutUrl: session.checkoutUrl
    },
    201
  );
});
