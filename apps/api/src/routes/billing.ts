import { randomBytes } from 'node:crypto';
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
  promoCodes,
  users
} from '@tool-school/db';
import {
  AppError,
  calculateOrderFees,
  changeSubscriptionSchema,
  claimReferralSchema,
  formatSubscriptionOrderLabel,
  getOrderTypeForPlanTier,
  isSubscriptionOrderType,
  resolvePlanTierFromOrder
} from '@tool-school/shared';
import { and, asc, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { db } from '../lib/db';
import { generateInvoicePdfBuffer } from '../lib/invoice-pdf';
import { enqueueLifecycleNotification } from '../lib/notifications';
import { getPaymentProvider } from '../lib/payments';
import {
  getApiPlanCatalog,
  getApiPlanComparisonRows,
  getApiPlanDefinition,
  getApiPlanPriceIdr
} from '../lib/plans';
import { invalidateUserBillingCaches, redis } from '../lib/redis';
import { buildPublicInvoiceUrl, verifyPublicInvoiceToken } from '../lib/signed-tokens';
import { parseJsonBody, parseUuidParam } from '../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../middleware/auth';
import type { AppBindings } from '../types';

export const billingRoutes = new Hono<AppBindings>();

function getMonthRangeUtc(now = new Date()): { start: Date; nextReset: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  const nextReset = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0)
  );
  return { start, nextReset };
}

billingRoutes.get('/plans', async (c) => {
  return c.json({
    plans: getApiPlanCatalog(),
    comparisonRows: getApiPlanComparisonRows()
  });
});

billingRoutes.get('/overview', requireAuth, async (c) => {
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
            .where(eq(chapterProgress.userId, user.id)),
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
            .where(eq(labSubmissions.userId, user.id)),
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

  const completedChapterIds = new Set(
    progressRows.filter((row) => row.isCompleted).map((row) => row.chapterId)
  );
  const submissionStatusByLabId = new Map(
    submissionRows.map((row) => [row.labId, row.status])
  );
  const certByCourseId = new Map(
    certRows.map((row) => [row.courseId, row.certificateCode])
  );

  const enrichedOwnedCourses = ownedCourses.map((course) => {
    const chList = courseChapterRows.filter((row) => row.courseId === course.courseId);
    const completedChapters = chList.filter((row) => completedChapterIds.has(row.id)).length;
    const firstIncomplete = chList.find((row) => !completedChapterIds.has(row.id));

    const courseLabList = labRows.filter((row) => row.courseId === course.courseId);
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

billingRoutes.post('/subscription/change', requireAuth, async (c) => {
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

  const session = await provider.createCheckoutSession({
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

const PUBLIC_INVOICE_PDF_LIMIT_PER_MIN = 15;
const fallbackInvoiceIpBuckets = new Map<string, { count: number; resetAt: number }>();

function extractClientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return headers.get('x-real-ip')?.trim() || 'local';
}

async function enforcePublicInvoiceRateLimit(ip: string): Promise<void> {
  const key = `ts:invoice:rl:${ip}`;
  try {
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, 60);
    }
    if (count > PUBLIC_INVOICE_PDF_LIMIT_PER_MIN) {
      throw new AppError(
        'RATE_LIMITED',
        429,
        'Too many invoice download requests from this IP. Please retry in a minute.'
      );
    }
    return;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
  }

  const now = Date.now();
  const entry = fallbackInvoiceIpBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    fallbackInvoiceIpBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return;
  }
  entry.count += 1;
  if (entry.count > PUBLIC_INVOICE_PDF_LIMIT_PER_MIN) {
    throw new AppError(
      'RATE_LIMITED',
      429,
      'Too many invoice download requests from this IP. Please retry in a minute.'
    );
  }
}

async function buildPaidOrderInvoicePdfResponse(
  orderId: string,
  ifNoneMatchHeader?: string | null
): Promise<Response> {
  const rows = await db
    .select({
      order: orders,
      courseTitle: courses.title,
      customerName: users.name,
      customerEmail: users.email
    })
    .from(orders)
    .innerJoin(users, eq(orders.userId, users.id))
    .leftJoin(courses, eq(orders.courseId, courses.id))
    .where(eq(orders.id, orderId))
    .limit(1);

  const record = rows[0];
  if (!record) {
    throw new AppError('NOT_FOUND', 404, 'Order not found');
  }

  if (record.order.status !== 'PAID' || !record.order.paidAt) {
    throw new AppError(
      'CONFLICT',
      409,
      'Invoice is only available for settled PAID orders'
    );
  }

  const etag = `"inv-${record.order.id}-${record.order.paidAt.getTime()}"`;
  if (ifNoneMatchHeader && ifNoneMatchHeader === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': 'private, max-age=300'
      }
    });
  }

  const shortId = record.order.id.slice(0, 8).toUpperCase();
  const invoiceNumber = `INV-${record.order.paidAt.getUTCFullYear()}-${shortId}`;
  const itemTitle =
    record.order.orderType === 'COURSE_PURCHASE'
      ? (record.courseTitle ?? 'Tool School Course')
      : formatSubscriptionOrderLabel(
          record.order.orderType,
          record.order.targetPlanTier,
          record.order.billingCycle
        );

  const pdfBuffer = await generateInvoicePdfBuffer({
    invoiceNumber,
    orderId: record.order.id,
    customerName: record.customerName,
    customerEmail: record.customerEmail,
    orderType: record.order.orderType,
    targetPlanTier: record.order.targetPlanTier,
    billingCycle: record.order.billingCycle,
    itemTitle,
    amountIdr: record.order.amountIdr,
    platformFeeIdr: record.order.platformFeeIdr,
    creatorNetIdr: record.order.creatorNetIdr,
    provider: record.order.provider,
    providerRef: record.order.providerRef,
    paidAt: record.order.paidAt,
    vatPercent: env.INVOICE_VAT_PERCENT,
    companyNpwp: env.COMPANY_NPWP ?? null
  });

  return new Response(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${invoiceNumber}.pdf"`,
      ETag: etag,
      'Cache-Control': 'private, max-age=300'
    }
  });
}

billingRoutes.get('/invoices/public/:token', async (c) => {
  await enforcePublicInvoiceRateLimit(extractClientIp(c.req.raw.headers));
  const token = c.req.param('token');
  const verified = verifyPublicInvoiceToken(token);
  if (!verified) {
    throw new AppError('UNAUTHORIZED', 401, 'Invoice link is invalid or expired');
  }
  return buildPaidOrderInvoicePdfResponse(
    verified.orderId,
    c.req.raw.headers.get('if-none-match')
  );
});

billingRoutes.get('/referral', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);

  const userRows = await db
    .select({ referralCode: users.referralCode })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  let code = userRows[0]?.referralCode ?? null;
  if (!code) {
    code = `TS-${randomBytes(4).toString('hex').toUpperCase()}`;
    await db
      .update(users)
      .set({ referralCode: code, updatedAt: new Date() })
      .where(eq(users.id, user.id));
  }

  const referredRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .where(eq(users.referredByUserId, user.id));

  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  return c.json({
    referralCode: code,
    referredCount: referredRows[0]?.count ?? 0,
    shareUrl: `${appUrl}/courses/production-api-starter-kit-free-bootcamp?ref=${code}`
  });
});

billingRoutes.post('/referral/claim', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, claimReferralSchema);
  const normalizedCode = body.referralCode.trim().toUpperCase();

  const [selfRows, referrerRows] = await Promise.all([
    db
      .select({ referredByUserId: users.referredByUserId })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1),
    db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.referralCode, normalizedCode))
      .limit(1)
  ]);

  if (selfRows[0]?.referredByUserId) {
    return c.json({ attributed: false, reason: 'already_attributed' });
  }

  const referrer = referrerRows[0];
  if (!referrer || referrer.id === user.id) {
    return c.json({ attributed: false, reason: 'invalid_code' });
  }

  await db
    .update(users)
    .set({ referredByUserId: referrer.id, updatedAt: new Date() })
    .where(eq(users.id, user.id));

  return c.json({ attributed: true, referralCode: normalizedCode });
});

billingRoutes.get('/orders/:orderId/invoice', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const orderId = parseUuidParam(c.req.param('orderId'), 'orderId');

  const rows = await db
    .select({ userId: orders.userId })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  const record = rows[0];
  if (!record) {
    throw new AppError('NOT_FOUND', 404, 'Order not found');
  }

  if (record.userId !== user.id && user.role !== 'ADMIN') {
    throw new AppError('FORBIDDEN', 403, 'You do not have access to this invoice');
  }

  return buildPaidOrderInvoicePdfResponse(orderId);
});

billingRoutes.post('/orders/:orderId/verify', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const orderId = parseUuidParam(c.req.param('orderId'), 'orderId');

  const rows = await db
    .select({
      order: orders,
      courseSlug: courses.slug,
      courseTitle: courses.title
    })
    .from(orders)
    .leftJoin(courses, eq(orders.courseId, courses.id))
    .where(eq(orders.id, orderId))
    .limit(1);

  const record = rows[0];
  if (!record) {
    throw new AppError('NOT_FOUND', 404, 'Order not found');
  }

  if (record.order.userId !== user.id && user.role !== 'ADMIN') {
    throw new AppError('FORBIDDEN', 403, 'You do not have access to this order');
  }

  let currentStatus = record.order.status;
  const isPlaceholderProvider =
    record.order.providerRef?.startsWith('midtrans-sim-') ||
    record.order.providerRef?.startsWith('stripe-sim-');

  const settleOrder = async (providerRef: string | null) => {
    const now = new Date();
    const didTransition = await db.transaction(async (tx) => {
      const updated = await tx
        .update(orders)
        .set({
          status: 'PAID',
          paidAt: now,
          providerRef: providerRef ?? record.order.providerRef
        })
        .where(and(eq(orders.id, orderId), ne(orders.status, 'PAID')))
        .returning({ id: orders.id });

      if (!updated[0]) {
        return false;
      }

      if (record.order.orderType === 'COURSE_PURCHASE' && record.order.courseId) {
        const existing = await tx
          .select({ id: enrollments.id })
          .from(enrollments)
          .where(
            and(
              eq(enrollments.userId, record.order.userId),
              eq(enrollments.courseId, record.order.courseId)
            )
          )
          .limit(1);

        if (existing[0]) {
          await tx
            .update(enrollments)
            .set({ status: 'ACTIVE', enrolledAt: now })
            .where(eq(enrollments.id, existing[0].id));
        } else {
          await tx.insert(enrollments).values({
            userId: record.order.userId,
            courseId: record.order.courseId,
            status: 'ACTIVE',
            enrolledAt: now
          });
        }
      } else if (isSubscriptionOrderType(record.order.orderType)) {
        const resolvedTier =
          resolvePlanTierFromOrder(record.order.orderType, record.order.targetPlanTier) ?? 'PRO';
        const resolvedCycle = record.order.billingCycle ?? 'MONTHLY';
        const durationDays = resolvedCycle === 'ANNUAL' ? 365 : 30;
        const planExpiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);
        await tx
          .update(users)
          .set({
            planTier: resolvedTier,
            planBillingCycle: resolvedCycle,
            planExpiresAt,
            updatedAt: now
          })
          .where(eq(users.id, record.order.userId));
      }

      return true;
    });

    await invalidateUserBillingCaches(record.order.userId, record.order.courseId);
    if (
      didTransition &&
      record.order.orderType === 'COURSE_PURCHASE' &&
      record.courseTitle &&
      record.courseSlug
    ) {
      const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
      const learnUrl = `${appUrl}/learn/${record.courseSlug}`;
      const invoiceUrl = buildPublicInvoiceUrl(record.order.id);
      await enqueueLifecycleNotification({
        userId: record.order.userId,
        eventType: 'WELCOME_ENROLLMENT',
        idempotencyKey: `WELCOME_ENROLLMENT:${record.order.id}`,
        subject: `Access Unlocked: ${record.courseTitle}`,
        textBody: `Your enrollment in ${record.courseTitle} is confirmed! Dive into the chapters, submit the hands-on labs for creator review, and claim your certificate.`,
        actionUrl: learnUrl,
        actionLabel: 'Open Course',
        templateParams: [user.name, record.courseTitle, learnUrl],
        receipt: {
          orderId: record.order.id,
          itemTitle: record.courseTitle,
          amountIdr: record.order.amountIdr,
          invoiceUrl,
          paidAt: now.toISOString()
        }
      });
    }
    currentStatus = 'PAID';
  };

  if (currentStatus === 'PENDING' && isPlaceholderProvider) {
    await settleOrder(record.order.providerRef);
  } else if (
    currentStatus === 'PENDING' &&
    env.MIDTRANS_SERVER_KEY &&
    !env.MIDTRANS_SERVER_KEY.includes('replace-me')
  ) {
    const midtransBaseUrl = env.MIDTRANS_IS_PRODUCTION
      ? 'https://api.midtrans.com'
      : 'https://api.sandbox.midtrans.com';
    const authHeader = Buffer.from(`${env.MIDTRANS_SERVER_KEY}:`).toString('base64');

    const statusRes = await fetch(`${midtransBaseUrl}/v2/${orderId}/status`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Basic ${authHeader}`
      }
    });

    if (statusRes.ok) {
      const payload = (await statusRes.json()) as {
        transaction_status?: string;
        fraud_status?: string;
        transaction_id?: string;
      };

      const isSettled =
        payload.transaction_status === 'settlement' ||
        (payload.transaction_status === 'capture' && payload.fraud_status !== 'challenge');

      if (isSettled) {
        await settleOrder(payload.transaction_id ?? record.order.providerRef);
      }
    }
  }

  return c.json({
    orderId: record.order.id,
    status: currentStatus,
    orderType: record.order.orderType,
    targetPlanTier: resolvePlanTierFromOrder(
      record.order.orderType,
      record.order.targetPlanTier
    ),
    billingCycle: record.order.billingCycle,
    courseSlug: record.courseSlug,
    courseTitle: record.courseTitle
  });
});

billingRoutes.post('/orders/:orderId/retry', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const orderId = parseUuidParam(c.req.param('orderId'), 'orderId');

  const rows = await db
    .select({
      order: orders,
      courseTitle: courses.title
    })
    .from(orders)
    .leftJoin(courses, eq(orders.courseId, courses.id))
    .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
    .limit(1);

  const record = rows[0];
  if (!record) {
    throw new AppError('NOT_FOUND', 404, 'Order not found');
  }

  if (record.order.status !== 'PENDING') {
    throw new AppError('CONFLICT', 409, 'Only pending orders can be resumed');
  }

  const provider = getPaymentProvider();
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  const itemName =
    record.courseTitle ??
    formatSubscriptionOrderLabel(
      record.order.orderType,
      record.order.targetPlanTier,
      record.order.billingCycle
    );

  const freshOrder = await db.transaction(async (tx) => {
    const expired = await tx
      .update(orders)
      .set({ status: 'EXPIRED' })
      .where(and(eq(orders.id, record.order.id), eq(orders.status, 'PENDING')))
      .returning({ id: orders.id });

    if (!expired[0]) {
      throw new AppError('CONFLICT', 409, 'Order is no longer pending');
    }

    const inserted = await tx
      .insert(orders)
      .values({
        userId: user.id,
        courseId: record.order.courseId,
        orderType: record.order.orderType,
        targetPlanTier: record.order.targetPlanTier,
        billingCycle: record.order.billingCycle,
        amountIdr: record.order.amountIdr,
        discountIdr: record.order.discountIdr,
        promoCode: record.order.promoCode,
        platformFeeIdr: record.order.platformFeeIdr,
        creatorNetIdr: record.order.creatorNetIdr,
        status: 'PENDING',
        provider: provider.name
      })
      .returning();

    return inserted[0];
  });

  if (!freshOrder) {
    throw new AppError('INTERNAL_ERROR', 500, 'Failed to create replacement checkout order');
  }

  const session = await provider.createCheckoutSession({
    orderId: freshOrder.id,
    userId: user.id,
    userEmail: user.email,
    userName: user.name,
    orderType: freshOrder.orderType,
    courseId: freshOrder.courseId,
    targetPlanTier: freshOrder.targetPlanTier,
    billingCycle: freshOrder.billingCycle,
    itemName,
    amountIdr: freshOrder.amountIdr,
    successUrl: `${appUrl}/billing?payment=success&orderId=${freshOrder.id}`,
    cancelUrl: `${appUrl}/billing`
  });

  await db
    .update(orders)
    .set({ providerRef: session.providerRef })
    .where(eq(orders.id, freshOrder.id));

  return c.json({
    orderId: freshOrder.id,
    checkoutUrl: session.checkoutUrl,
    mode: session.mode
  });
});

billingRoutes.delete('/orders/:orderId', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const orderId = parseUuidParam(c.req.param('orderId'), 'orderId');

  const cancelled = await db.transaction(async (tx) => {
    const updated = await tx
      .update(orders)
      .set({ status: 'EXPIRED' })
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.userId, user.id),
          eq(orders.status, 'PENDING')
        )
      )
      .returning({ id: orders.id, promoCode: orders.promoCode });

    const row = updated[0];
    if (!row) {
      return null;
    }

    if (row.promoCode) {
      await tx
        .update(promoCodes)
        .set({ usedCount: sql`greatest(${promoCodes.usedCount} - 1, 0)` })
        .where(eq(promoCodes.code, row.promoCode));
    }

    return row;
  });

  if (!cancelled) {
    throw new AppError('CONFLICT', 409, 'Pending order not found or already finalized');
  }

  return c.json({ cancelled: true, orderId: cancelled.id });
});
