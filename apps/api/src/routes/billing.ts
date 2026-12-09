import { aiUsageLogs, courses, enrollments, orders, users } from '@tool-school/db';
import {
  AppError,
  calculateOrderFees,
  changeSubscriptionSchema,
  formatSubscriptionOrderLabel,
  getOrderTypeForPlanTier,
  isSubscriptionOrderType,
  resolvePlanTierFromOrder
} from '@tool-school/shared';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { db } from '../lib/db';
import { generateInvoicePdfBuffer } from '../lib/invoice-pdf';
import { getPaymentProvider } from '../lib/payments';
import {
  getApiPlanCatalog,
  getApiPlanComparisonRows,
  getApiPlanDefinition,
  getApiPlanPriceIdr
} from '../lib/plans';
import { invalidateUserBillingCaches } from '../lib/redis';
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
        planBillingCycle: users.planBillingCycle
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
  const plans = getApiPlanCatalog();
  const activePlan = getApiPlanDefinition(planTier);

  const usage = usageRows[0] ?? {
    messagesUsed: 0,
    quizzesUsed: 0,
    summariesUsed: 0,
    promptTokens: 0,
    completionTokens: 0
  };

  return c.json({
    subscription: {
      planTier,
      billingCycle,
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
    ownedCourses,
    orders: orderHistory
  });
});

billingRoutes.post('/subscription/change', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, changeSubscriptionSchema);

  const freshUserRows = await db
    .select({
      planTier: users.planTier,
      planBillingCycle: users.planBillingCycle
    })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  const currentTier = freshUserRows[0]?.planTier ?? user.planTier;
  const currentCycle = freshUserRows[0]?.planBillingCycle ?? 'MONTHLY';

  if (body.targetPlanTier === 'FREE') {
    if (currentTier === 'FREE') {
      throw new AppError('CONFLICT', 409, 'Your account is already on the Starter plan');
    }

    await db
      .update(users)
      .set({
        planTier: 'FREE',
        planBillingCycle: 'MONTHLY',
        updatedAt: new Date()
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

billingRoutes.get('/orders/:orderId/invoice', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const orderId = parseUuidParam(c.req.param('orderId'), 'orderId');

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

  if (record.order.userId !== user.id && user.role !== 'ADMIN') {
    throw new AppError('FORBIDDEN', 403, 'You do not have access to this invoice');
  }

  if (record.order.status !== 'PAID' || !record.order.paidAt) {
    throw new AppError(
      'CONFLICT',
      409,
      'Invoice is only available for settled PAID orders'
    );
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
    paidAt: record.order.paidAt
  });

  return new Response(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${invoiceNumber}.pdf"`,
      'Cache-Control': 'private, no-store'
    }
  });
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
    await db.transaction(async (tx) => {
      await tx
        .update(orders)
        .set({
          status: 'PAID',
          paidAt: now,
          providerRef: providerRef ?? record.order.providerRef
        })
        .where(eq(orders.id, orderId));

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
        await tx
          .update(users)
          .set({
            planTier: resolvedTier,
            planBillingCycle: record.order.billingCycle ?? 'MONTHLY',
            updatedAt: now
          })
          .where(eq(users.id, record.order.userId));
      }
    });

    await invalidateUserBillingCaches(record.order.userId, record.order.courseId);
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
