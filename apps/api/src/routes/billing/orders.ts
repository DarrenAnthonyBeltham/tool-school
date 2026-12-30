import { courses, enrollments, orders, promoCodes } from '@tool-school/db';
import {
  AppError,
  formatSubscriptionOrderLabel,
  resolvePlanTierFromOrder
} from '@tool-school/shared';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../../env';
import { db } from '../../lib/db';
import { getPaymentProvider } from '../../lib/payments';
import { enforceFixedWindowRateLimit, extractClientIp } from '../../lib/rate-limit';
import { verifyPublicInvoiceToken } from '../../lib/signed-tokens';
import { parseUuidParam } from '../../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../../middleware/auth';
import {
  checkOrderSettledWithProvider,
  failOrExpirePendingOrderInTx,
  runPostSettlementSideEffects,
  settlePendingOrderInTx
} from '../../services/order-settlement';
import type { AppBindings } from '../../types';
import { buildPaidOrderInvoicePdfResponse } from './invoice-response';

export const billingOrderRoutes = new Hono<AppBindings>();

const PUBLIC_INVOICE_PDF_LIMIT_PER_MIN = 15;

billingOrderRoutes.get('/invoices/public/:token', async (c) => {
  const ip = extractClientIp(c.req.raw.headers);
  await enforceFixedWindowRateLimit({
    key: `ts:invoice:rl:${ip}`,
    limit: PUBLIC_INVOICE_PDF_LIMIT_PER_MIN,
    windowSeconds: 60,
    message: 'Too many invoice download requests from this IP. Please retry in a minute.'
  });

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

billingOrderRoutes.get('/orders/:orderId/invoice', requireAuth, async (c) => {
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

  return buildPaidOrderInvoicePdfResponse(
    orderId,
    c.req.raw.headers.get('if-none-match')
  );
});

billingOrderRoutes.post('/orders/:orderId/verify', requireAuth, async (c) => {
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

  if (currentStatus === 'PENDING') {
    const providerCheck = await checkOrderSettledWithProvider(record.order);
    if (providerCheck.settled) {
      const settlement = await db.transaction(async (tx) =>
        settlePendingOrderInTx(tx, {
          order: record.order,
          providerRef: providerCheck.providerRef,
          expectedGrossAmountIdr: providerCheck.grossAmountIdr,
          recipientName: user.name
        })
      );
      await runPostSettlementSideEffects(settlement);
      if (settlement.transitioned) {
        currentStatus = 'PAID';
      } else {
        const refreshed = await db
          .select({ status: orders.status })
          .from(orders)
          .where(eq(orders.id, record.order.id))
          .limit(1);
        currentStatus = refreshed[0]?.status ?? currentStatus;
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

billingOrderRoutes.post('/orders/:orderId/retry', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const orderId = parseUuidParam(c.req.param('orderId'), 'orderId');

  const rows = await db
    .select({
      order: orders,
      courseTitle: courses.title,
      courseStatus: courses.status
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

  const preRetryCheck = await checkOrderSettledWithProvider(record.order);
  if (preRetryCheck.settled) {
    const settlement = await db.transaction(async (tx) =>
      settlePendingOrderInTx(tx, {
        order: record.order,
        providerRef: preRetryCheck.providerRef,
        expectedGrossAmountIdr: preRetryCheck.grossAmountIdr,
        recipientName: user.name
      })
    );
    await runPostSettlementSideEffects(settlement);
    throw new AppError(
      'CONFLICT',
      409,
      'This order was already paid and has just been confirmed on your account. Refresh Billing to access it.'
    );
  }

  if (record.order.orderType === 'COURSE_PURCHASE' && record.order.courseId) {
    if (record.courseStatus !== 'PUBLISHED') {
      throw new AppError('CONFLICT', 409, 'This course is no longer available for purchase');
    }

    const existingEnrollment = await db
      .select({ id: enrollments.id })
      .from(enrollments)
      .where(
        and(
          eq(enrollments.userId, user.id),
          eq(enrollments.courseId, record.order.courseId),
          eq(enrollments.status, 'ACTIVE')
        )
      )
      .limit(1);

    if (existingEnrollment[0]) {
      throw new AppError('CONFLICT', 409, 'You are already enrolled in this course');
    }
  }

  if (record.order.promoCode) {
    const promoRows = await db
      .select({
        isActive: promoCodes.isActive,
        expiresAt: promoCodes.expiresAt
      })
      .from(promoCodes)
      .where(eq(promoCodes.code, record.order.promoCode))
      .limit(1);

    const promo = promoRows[0];
    if (
      !promo ||
      !promo.isActive ||
      (promo.expiresAt && promo.expiresAt.getTime() <= Date.now())
    ) {
      throw new AppError(
        'CONFLICT',
        409,
        'The promo code on this pending order has expired. Please start a new checkout.'
      );
    }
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
    const expired = await failOrExpirePendingOrderInTx(tx, {
      orderId: record.order.id,
      userId: user.id,
      nextStatus: 'EXPIRED',
      refundPromoUsage: false
    });

    if (!expired) {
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

  let session: Awaited<ReturnType<typeof provider.createCheckoutSession>>;
  try {
    session = await provider.createCheckoutSession({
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
  } catch (error) {
    await db.transaction(async (tx) => {
      await failOrExpirePendingOrderInTx(tx, {
        orderId: freshOrder.id,
        nextStatus: 'FAILED',
        refundPromoUsage: true
      });
    });
    throw error;
  }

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

billingOrderRoutes.delete('/orders/:orderId', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const orderId = parseUuidParam(c.req.param('orderId'), 'orderId');

  const cancelled = await db.transaction(async (tx) =>
    failOrExpirePendingOrderInTx(tx, {
      orderId,
      userId: user.id,
      nextStatus: 'EXPIRED',
      refundPromoUsage: true
    })
  );

  if (!cancelled) {
    throw new AppError('CONFLICT', 409, 'Pending order not found or already finalized');
  }

  return c.json({ cancelled: true, orderId: cancelled.id });
});
