import { randomUUID } from 'node:crypto';
import { courses, enrollments, orders, promoCodes, users } from '@tool-school/db';
import {
  AppError,
  calculateOrderFees,
  calculatePromoDiscountIdr,
  checkoutRequestSchema,
  formatSubscriptionOrderLabel,
  getOrderTypeForPlanTier,
  validatePromoCodeSchema,
  type BillingCycle,
  type OrderType,
  type PlanTier,
  type PromoDiscountType
} from '@tool-school/shared';
import { and, eq, gt, isNull, lt, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { db } from '../lib/db';
import { withDbRetry } from '../lib/db-retry';
import {
  beginIdempotentRequest,
  completeIdempotentRequest,
  normalizeIdempotencyKey,
  releaseIdempotentRequest
} from '../lib/idempotency';
import { getPaymentProvider } from '../lib/payments';
import { getApiPlanPriceIdr } from '../lib/plans';
import { enforceFixedWindowRateLimit } from '../lib/rate-limit';
import { parseJsonBody } from '../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../middleware/auth';
import {
  failOrExpirePendingOrderInTx,
  runPostSettlementSideEffects,
  settlePendingOrderInTx
} from '../services/order-settlement';
import type { AppBindings } from '../types';

export const checkoutRoutes = new Hono<AppBindings>({ strict: false });

async function resolveBaseAmountForPromo(input: {
  orderType: OrderType;
  courseId?: string;
  courseSlug?: string;
  targetPlanTier?: 'PRO' | 'MAX';
  billingCycle?: BillingCycle;
}): Promise<number> {
  if (input.orderType === 'COURSE_PURCHASE') {
    const rows = await db
      .select({ priceIdr: courses.priceIdr, status: courses.status })
      .from(courses)
      .where(
        input.courseId
          ? eq(courses.id, input.courseId)
          : eq(courses.slug, input.courseSlug ?? '')
      )
      .limit(1);
    const course = rows[0];
    if (!course || course.status !== 'PUBLISHED') {
      throw new AppError('NOT_FOUND', 404, 'Published course not found');
    }
    return course.priceIdr;
  }

  const tier: 'PRO' | 'MAX' =
    input.targetPlanTier ?? (input.orderType === 'AI_MAX_SUBSCRIPTION' ? 'MAX' : 'PRO');
  return getApiPlanPriceIdr(tier, input.billingCycle ?? 'MONTHLY');
}

async function evaluatePromoCode(rawCode: string, baseAmountIdr: number) {
  const normalizedCode = rawCode.trim().toUpperCase();
  const rows = await db
    .select()
    .from(promoCodes)
    .where(eq(promoCodes.code, normalizedCode))
    .limit(1);

  const promo = rows[0];
  if (!promo || !promo.isActive) {
    throw new AppError('NOT_FOUND', 404, 'Promo code is invalid or inactive');
  }
  if (promo.expiresAt && promo.expiresAt.getTime() <= Date.now()) {
    throw new AppError('CONFLICT', 409, 'This promo code has expired');
  }
  if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) {
    throw new AppError('CONFLICT', 409, 'This promo code has reached its redemption limit');
  }
  if (baseAmountIdr < promo.minAmountIdr) {
    throw new AppError(
      'CONFLICT',
      409,
      `This promo code requires a minimum purchase of Rp ${promo.minAmountIdr.toLocaleString('id-ID')}`
    );
  }

  const discountType: PromoDiscountType =
    promo.discountType === 'FIXED_IDR' ? 'FIXED_IDR' : 'PERCENT';
  const { discountIdr, finalAmountIdr } = calculatePromoDiscountIdr({
    baseAmountIdr,
    discountType,
    discountValue: promo.discountValue
  });

  return {
    id: promo.id,
    code: promo.code,
    discountType,
    discountValue: promo.discountValue,
    baseAmountIdr,
    discountIdr,
    finalAmountIdr
  };
}

checkoutRoutes.post('/validate-promo', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  await enforceFixedWindowRateLimit({
    key: `ts:promo:validate:rl:${user.id}`,
    limit: 20,
    windowSeconds: 60,
    message: 'Too many promo validation attempts. Please wait a minute.'
  });
  const body = await parseJsonBody(c, validatePromoCodeSchema);
  const baseAmountIdr = await resolveBaseAmountForPromo(body);
  if (baseAmountIdr <= 0) {
    throw new AppError('CONFLICT', 409, 'Free courses do not require a promo code');
  }
  const promo = await evaluatePromoCode(body.code, baseAmountIdr);
  return c.json({ promo });
});

checkoutRoutes.post('/', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  await enforceFixedWindowRateLimit({
    key: `ts:checkout:rl:${user.id}`,
    limit: 15,
    windowSeconds: 60,
    message: 'Too many checkout requests. Please wait a minute.'
  });

  const rawIdempotencyKey = normalizeIdempotencyKey(c.req.header('idempotency-key'));
  let idempotencyStorageKey: string | null = null;
  if (rawIdempotencyKey) {
    const idem = await beginIdempotentRequest({
      scope: `checkout:${user.id}`,
      key: rawIdempotencyKey
    });
    if (idem.state === 'REPLAY') {
      return c.json(idem.body, idem.statusCode as 200 | 201);
    }
    idempotencyStorageKey = idem.storageKey;
  }

  try {
  const body = await parseJsonBody(c, checkoutRequestSchema);
  const provider = getPaymentProvider();
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');

  let courseId: string | null = null;
  let resolvedOrderType: OrderType = body.orderType;
  let targetPlanTier: PlanTier | null = null;
  let billingCycle: BillingCycle | null = null;
  let itemName = 'Tool School AI Pro (Monthly)';
  let amountIdr = env.AI_PRO_PRICE_IDR;

  if (body.orderType === 'COURSE_PURCHASE') {
    const courseRows = await db
      .select({
        id: courses.id,
        creatorId: courses.creatorId,
        slug: courses.slug,
        title: courses.title,
        priceIdr: courses.priceIdr,
        status: courses.status
      })
      .from(courses)
      .where(
        body.courseId
          ? eq(courses.id, body.courseId)
          : eq(courses.slug, body.courseSlug ?? '')
      )
      .limit(1);

    const course = courseRows[0];
    if (!course || course.status !== 'PUBLISHED') {
      throw new AppError('NOT_FOUND', 404, 'Published course not found');
    }

    if (course.creatorId === user.id) {
      throw new AppError('CONFLICT', 409, 'You already own this course as its creator');
    }

    const existingEnrollment = await db
      .select({ id: enrollments.id })
      .from(enrollments)
      .where(
        and(
          eq(enrollments.userId, user.id),
          eq(enrollments.courseId, course.id),
          eq(enrollments.status, 'ACTIVE')
        )
      )
      .limit(1);

    if (existingEnrollment[0]) {
      throw new AppError('CONFLICT', 409, 'You are already enrolled in this course');
    }

    courseId = course.id;
    itemName = course.title;
    amountIdr = Math.max(0, course.priceIdr);
  } else {
    const resolvedTier: 'PRO' | 'MAX' =
      body.targetPlanTier ??
      (body.orderType === 'AI_MAX_SUBSCRIPTION' ? 'MAX' : 'PRO');
    const resolvedCycle: BillingCycle = body.billingCycle ?? 'MONTHLY';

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

    if (currentTier === resolvedTier && currentCycle === resolvedCycle) {
      throw new AppError(
        'CONFLICT',
        409,
        `Your account is already active on ${formatSubscriptionOrderLabel(getOrderTypeForPlanTier(resolvedTier), resolvedTier, resolvedCycle)}`
      );
    }

    resolvedOrderType = getOrderTypeForPlanTier(resolvedTier);
    targetPlanTier = resolvedTier;
    billingCycle = resolvedCycle;
    amountIdr = getApiPlanPriceIdr(resolvedTier, resolvedCycle);
    itemName = formatSubscriptionOrderLabel(resolvedOrderType, resolvedTier, resolvedCycle);
  }

  let appliedPromoCode: string | null = null;
  let discountIdr = 0;

  const trimmedPromo = body.promoCode?.trim();
  const promoCandidate =
    trimmedPromo && amountIdr > 0 ? await evaluatePromoCode(trimmedPromo, amountIdr) : null;

  if (promoCandidate) {
    appliedPromoCode = promoCandidate.code;
    discountIdr = promoCandidate.discountIdr;
    amountIdr = promoCandidate.finalAmountIdr;
  }

  const claimPromoInTx = async (
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0]
  ) => {
    if (!promoCandidate) {
      return;
    }
    const claimed = await tx
      .update(promoCodes)
      .set({ usedCount: sql`${promoCodes.usedCount} + 1` })
      .where(
        and(
          eq(promoCodes.id, promoCandidate.id),
          eq(promoCodes.isActive, true),
          or(isNull(promoCodes.expiresAt), gt(promoCodes.expiresAt, new Date())),
          or(isNull(promoCodes.maxUses), lt(promoCodes.usedCount, promoCodes.maxUses))
        )
      )
      .returning({ id: promoCodes.id });

    if (!claimed[0]) {
      throw new AppError('CONFLICT', 409, 'This promo code has reached its redemption limit');
    }
  };

  if (amountIdr <= 0) {
    const now = new Date();
    const freeProviderRef = `FREE-${randomUUID()}`;
    const { settledOrder, settlement } = await withDbRetry(
      () =>
        db.transaction(async (tx) => {
          await claimPromoInTx(tx);

          const inserted = await tx
            .insert(orders)
            .values({
              userId: user.id,
              courseId,
              orderType: resolvedOrderType,
              targetPlanTier,
              billingCycle,
              amountIdr: 0,
              discountIdr,
              promoCode: appliedPromoCode,
              platformFeeIdr: 0,
              creatorNetIdr: 0,
              status: 'PENDING',
              provider: provider.name,
              providerRef: freeProviderRef
            })
            .returning();

          const pendingOrder = inserted[0];
          if (!pendingOrder) {
            throw new AppError('INTERNAL_ERROR', 500, 'Failed to create free enrollment order');
          }

          const result = await settlePendingOrderInTx(tx, {
            order: pendingOrder,
            providerRef: freeProviderRef,
            paidAt: now,
            recipientName: user.name
          });

          return {
            settledOrder: { ...pendingOrder, status: 'PAID' as const, paidAt: now },
            settlement: result
          };
        }),
      { operation: 'checkout_free_order' }
    );

    await runPostSettlementSideEffects(settlement);

    const responseBody = {
      order: {
        id: settledOrder.id,
        orderType: settledOrder.orderType,
        courseId: settledOrder.courseId,
        targetPlanTier: settledOrder.targetPlanTier,
        billingCycle: settledOrder.billingCycle,
        amountIdr: settledOrder.amountIdr,
        discountIdr: settledOrder.discountIdr,
        promoCode: settledOrder.promoCode,
        platformFeeIdr: settledOrder.platformFeeIdr,
        creatorNetIdr: settledOrder.creatorNetIdr,
        status: settledOrder.status,
        provider: settledOrder.provider,
        providerRef: settledOrder.providerRef
      },
      checkoutUrl: `${appUrl}/billing?payment=success&orderId=${settledOrder.id}`,
      mode: 'free'
    };

    if (idempotencyStorageKey) {
      await completeIdempotentRequest({
        storageKey: idempotencyStorageKey,
        statusCode: 201,
        body: responseBody
      });
    }

    return c.json(responseBody, 201);
  }

  const fees = calculateOrderFees(amountIdr, resolvedOrderType, env.PLATFORM_FEE_PERCENT);

  const order = await withDbRetry(
    () =>
      db.transaction(async (tx) => {
        await claimPromoInTx(tx);

        const insertedRows = await tx
          .insert(orders)
          .values({
            userId: user.id,
            courseId,
            orderType: resolvedOrderType,
            targetPlanTier,
            billingCycle,
            amountIdr: fees.amountIdr,
            discountIdr,
            promoCode: appliedPromoCode,
            platformFeeIdr: fees.platformFeeIdr,
            creatorNetIdr: fees.creatorNetIdr,
            status: 'PENDING',
            provider: provider.name
          })
          .returning();

        return insertedRows[0];
      }),
    { operation: 'checkout_paid_order' }
  );

  if (!order) {
    throw new AppError('INTERNAL_ERROR', 500, 'Failed to create checkout order');
  }

  let session: Awaited<ReturnType<typeof provider.createCheckoutSession>>;
  try {
    session = await provider.createCheckoutSession({
      orderId: order.id,
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      orderType: resolvedOrderType,
      courseId,
      targetPlanTier,
      billingCycle,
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

  const responseBody = {
    order: {
      id: order.id,
      orderType: order.orderType,
      courseId: order.courseId,
      targetPlanTier: order.targetPlanTier,
      billingCycle: order.billingCycle,
      amountIdr: order.amountIdr,
      discountIdr: order.discountIdr,
      promoCode: order.promoCode,
      platformFeeIdr: order.platformFeeIdr,
      creatorNetIdr: order.creatorNetIdr,
      status: order.status,
      provider: order.provider,
      providerRef: session.providerRef
    },
    checkoutUrl: session.checkoutUrl,
    mode: session.mode
  };

  if (idempotencyStorageKey) {
    await completeIdempotentRequest({
      storageKey: idempotencyStorageKey,
      statusCode: 201,
      body: responseBody
    });
  }

  return c.json(responseBody, 201);
  } catch (error) {
    if (idempotencyStorageKey) {
      await releaseIdempotentRequest(idempotencyStorageKey);
    }
    throw error;
  }
});
