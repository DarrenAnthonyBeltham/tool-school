import { randomBytes } from 'node:crypto';
import {
  courses,
  creatorPayoutLedger,
  enrollments,
  orders,
  promoCodes,
  referralRewards,
  users,
  type Database
} from '@tool-school/db';
import {
  AppError,
  isSubscriptionOrderType,
  resolvePlanTierFromOrder
} from '@tool-school/shared';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { env } from '../env';
import { fetchWithTimeoutAndRetry } from '../lib/http-client';
import { enqueueLifecycleNotification } from '../lib/notifications';
import { invalidateUserBillingCaches } from '../lib/redis';
import { buildPublicInvoiceUrl } from '../lib/signed-tokens';

export type DbExecutor = Pick<Database, 'select' | 'insert' | 'update' | 'delete'>;

export interface SettledCourseInfo {
  orderId: string;
  userId: string;
  courseId: string;
  amountIdr: number;
  paidAt: Date;
  courseTitle: string;
  courseSlug: string;
  recipientName: string;
}

export interface ReferralRewardIssuedInfo {
  referrerUserId: string;
  promoCode: string;
  discountPercent: number;
}

export interface SettleOrderResult {
  transitioned: boolean;
  userId: string;
  courseId: string | null;
  settledCourse: SettledCourseInfo | null;
  referralRewardIssued: ReferralRewardIssuedInfo | null;
}

export async function settlePendingOrderInTx(
  tx: DbExecutor,
  params: {
    order: typeof orders.$inferSelect;
    providerRef?: string | null;
    expectedGrossAmountIdr?: number;
    paidAt?: Date;
    recipientName?: string;
  }
): Promise<SettleOrderResult> {
  const { order } = params;
  const paidAt = params.paidAt ?? new Date();

  if (
    params.expectedGrossAmountIdr !== undefined &&
    Math.abs(params.expectedGrossAmountIdr - order.amountIdr) > 0.001
  ) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Webhook gross amount (${params.expectedGrossAmountIdr}) does not match order amount (${order.amountIdr})`
    );
  }

  const transitioned = await tx
    .update(orders)
    .set({
      status: 'PAID',
      paidAt,
      providerRef: params.providerRef ?? order.providerRef
    })
    .where(and(eq(orders.id, order.id), eq(orders.status, 'PENDING')))
    .returning({ id: orders.id });

  if (!transitioned[0]) {
    return {
      transitioned: false,
      userId: order.userId,
      courseId: order.courseId,
      settledCourse: null,
      referralRewardIssued: null
    };
  }

  let settledCourse: SettledCourseInfo | null = null;
  let referralRewardIssued: ReferralRewardIssuedInfo | null = null;

  if (order.orderType === 'COURSE_PURCHASE' && order.courseId) {
    await tx
      .insert(enrollments)
      .values({
        userId: order.userId,
        courseId: order.courseId,
        status: 'ACTIVE',
        enrolledAt: paidAt
      })
      .onConflictDoUpdate({
        target: [enrollments.userId, enrollments.courseId],
        set: {
          status: 'ACTIVE',
          enrolledAt: paidAt
        }
      });

    const courseRows = await tx
      .select({
        creatorId: courses.creatorId,
        title: courses.title,
        slug: courses.slug
      })
      .from(courses)
      .where(eq(courses.id, order.courseId))
      .limit(1);

    const course = courseRows[0];
    if (course) {
      if (order.amountIdr > 0 || order.creatorNetIdr > 0 || order.platformFeeIdr > 0) {
        await tx
          .insert(creatorPayoutLedger)
          .values({
            creatorId: course.creatorId,
            orderId: order.id,
            grossIdr: order.amountIdr,
            platformFeeIdr: order.platformFeeIdr,
            netIdr: order.creatorNetIdr
          })
          .onConflictDoNothing({ target: creatorPayoutLedger.orderId });
      }

      let recipientName = params.recipientName;
      if (!recipientName) {
        const userRows = await tx
          .select({ name: users.name })
          .from(users)
          .where(eq(users.id, order.userId))
          .limit(1);
        recipientName = userRows[0]?.name || 'Learner';
      }

      settledCourse = {
        orderId: order.id,
        userId: order.userId,
        courseId: order.courseId,
        amountIdr: order.amountIdr,
        paidAt,
        courseTitle: course.title,
        courseSlug: course.slug,
        recipientName
      };
    }
  } else if (isSubscriptionOrderType(order.orderType)) {
    const resolvedTier =
      resolvePlanTierFromOrder(order.orderType, order.targetPlanTier) ?? 'PRO';
    const resolvedCycle = order.billingCycle ?? 'MONTHLY';
    const durationDays = resolvedCycle === 'ANNUAL' ? 365 : 30;
    const planExpiresAt = new Date(paidAt.getTime() + durationDays * 24 * 60 * 60 * 1000);

    await tx
      .update(users)
      .set({
        planTier: resolvedTier,
        planBillingCycle: resolvedCycle,
        planExpiresAt,
        updatedAt: paidAt
      })
      .where(eq(users.id, order.userId));
  }

  if (order.amountIdr > 0) {
    const buyerRows = await tx
      .select({ referredByUserId: users.referredByUserId })
      .from(users)
      .where(eq(users.id, order.userId))
      .limit(1);

    const referrerUserId = buyerRows[0]?.referredByUserId;
    if (referrerUserId && referrerUserId !== order.userId) {
      const existingReward = await tx
        .select({ id: referralRewards.id })
        .from(referralRewards)
        .where(
          and(
            eq(referralRewards.referrerUserId, referrerUserId),
            eq(referralRewards.referredUserId, order.userId)
          )
        )
        .limit(1);

      if (!existingReward[0]) {
        const rewardCode = `REF-${randomBytes(4).toString('hex').toUpperCase()}`;
        const discountPercent = 15;
        const expiresAt = new Date(paidAt.getTime() + 60 * 24 * 60 * 60 * 1000);

        const insertedPromo = await tx
          .insert(promoCodes)
          .values({
            code: rewardCode,
            discountType: 'PERCENT',
            discountValue: discountPercent,
            maxUses: 1,
            minAmountIdr: 0,
            expiresAt,
            isActive: true
          })
          .onConflictDoNothing({ target: promoCodes.code })
          .returning({ code: promoCodes.code });

        if (insertedPromo[0]) {
          const insertedReward = await tx
            .insert(referralRewards)
            .values({
              referrerUserId,
              referredUserId: order.userId,
              triggerOrderId: order.id,
              promoCode: rewardCode,
              discountPercent
            })
            .onConflictDoNothing()
            .returning({ id: referralRewards.id });

          if (insertedReward[0]) {
            referralRewardIssued = {
              referrerUserId,
              promoCode: rewardCode,
              discountPercent
            };
          } else {
            await tx.delete(promoCodes).where(eq(promoCodes.code, rewardCode));
          }
        }
      }
    }
  }

  return {
    transitioned: true,
    userId: order.userId,
    courseId: order.courseId,
    settledCourse,
    referralRewardIssued
  };
}

export async function failOrExpirePendingOrderInTx(
  tx: DbExecutor,
  params: {
    orderId: string;
    userId?: string;
    nextStatus: 'FAILED' | 'EXPIRED';
    providerRef?: string | null;
    refundPromoUsage?: boolean;
  }
): Promise<{ id: string; promoCode: string | null } | null> {
  const conditions = [eq(orders.id, params.orderId), eq(orders.status, 'PENDING')];
  if (params.userId) {
    conditions.push(eq(orders.userId, params.userId));
  }

  const updated = await tx
    .update(orders)
    .set({
      status: params.nextStatus,
      ...(params.providerRef !== undefined ? { providerRef: params.providerRef } : {})
    })
    .where(and(...conditions))
    .returning({ id: orders.id, promoCode: orders.promoCode });

  const row = updated[0];
  if (!row) {
    return null;
  }

  if (row.promoCode && (params.refundPromoUsage ?? true)) {
    await tx
      .update(promoCodes)
      .set({ usedCount: sql`greatest(${promoCodes.usedCount} - 1, 0)` })
      .where(eq(promoCodes.code, row.promoCode));
  }

  return row;
}

export async function refundOrderInTx(
  tx: DbExecutor,
  params: {
    order: typeof orders.$inferSelect;
    providerRef: string;
    refundedAt?: Date;
  }
): Promise<void> {
  const { order } = params;
  const refundedAt = params.refundedAt ?? new Date();

  const refunded = await tx
    .update(orders)
    .set({
      status: 'REFUNDED',
      providerRef: params.providerRef
    })
    .where(
      and(
        eq(orders.id, order.id),
        inArray(orders.status, ['PAID', 'REFUNDED'])
      )
    )
    .returning({ id: orders.id });

  if (!refunded[0]) {
    return;
  }

  const issuedRewards = await tx
    .select({ promoCode: referralRewards.promoCode })
    .from(referralRewards)
    .where(eq(referralRewards.triggerOrderId, order.id));

  for (const reward of issuedRewards) {
    await tx
      .update(promoCodes)
      .set({ isActive: false })
      .where(and(eq(promoCodes.code, reward.promoCode), eq(promoCodes.usedCount, 0)));
  }

  if (order.orderType === 'COURSE_PURCHASE' && order.courseId) {
    await tx
      .update(enrollments)
      .set({ status: 'REVOKED' })
      .where(
        and(eq(enrollments.userId, order.userId), eq(enrollments.courseId, order.courseId))
      );

    await tx
      .delete(creatorPayoutLedger)
      .where(eq(creatorPayoutLedger.orderId, order.id));
  } else if (isSubscriptionOrderType(order.orderType)) {
    const otherPaidSubOrders = await tx
      .select({
        id: orders.id,
        paidAt: orders.paidAt,
        billingCycle: orders.billingCycle
      })
      .from(orders)
      .where(
        and(
          eq(orders.userId, order.userId),
          ne(orders.id, order.id),
          eq(orders.status, 'PAID'),
          inArray(orders.orderType, ['AI_PRO_SUBSCRIPTION', 'AI_MAX_SUBSCRIPTION'])
        )
      );

    const refundedPaidMs = order.paidAt ? new Date(order.paidAt).getTime() : 0;
    const hasNewerActiveSubscription = otherPaidSubOrders.some((candidate) => {
      if (!candidate.paidAt) {
        return false;
      }
      const paidMs = new Date(candidate.paidAt).getTime();
      const durationMs =
        (candidate.billingCycle === 'ANNUAL' ? 365 : 30) * 24 * 60 * 60 * 1000;
      return paidMs >= refundedPaidMs && paidMs + durationMs > refundedAt.getTime();
    });

    if (!hasNewerActiveSubscription) {
      await tx
        .update(users)
        .set({
          planTier: 'FREE',
          planBillingCycle: 'MONTHLY',
          planExpiresAt: null,
          updatedAt: refundedAt
        })
        .where(eq(users.id, order.userId));
    }
  }
}

export async function runPostSettlementSideEffects(result: SettleOrderResult): Promise<void> {
  await invalidateUserBillingCaches(result.userId, result.courseId);

  if (result.transitioned && result.referralRewardIssued) {
    const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
    const reward = result.referralRewardIssued;
    await enqueueLifecycleNotification({
      userId: reward.referrerUserId,
      eventType: 'PROGRESS_NUDGE',
      idempotencyKey: `REFERRAL_REWARD:${reward.promoCode}`,
      subject: `You earned a ${reward.discountPercent}% Referral Reward (${reward.promoCode})`,
      textBody: `A teammate you referred just unlocked a Tool School playbook! Use single-use promo code ${reward.promoCode} at checkout for ${reward.discountPercent}% off your next course or AI plan (valid 60 days).`,
      actionUrl: `${appUrl}/courses`,
      actionLabel: 'Browse Playbooks',
      templateParams: ['Referrer', reward.promoCode, `${appUrl}/courses`]
    });
  }

  if (!result.transitioned || !result.settledCourse) {
    return;
  }

  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  const meta = result.settledCourse;
  const learnUrl = `${appUrl}/learn/${meta.courseSlug}`;
  const invoiceUrl = buildPublicInvoiceUrl(meta.orderId);

  await enqueueLifecycleNotification({
    userId: meta.userId,
    eventType: 'WELCOME_ENROLLMENT',
    idempotencyKey: `WELCOME_ENROLLMENT:${meta.orderId}`,
    subject: `Access Unlocked: ${meta.courseTitle}`,
    textBody: `Your enrollment in ${meta.courseTitle} is confirmed! Read the chapters, submit the hands-on labs for creator review, and earn your verifiable certificate.`,
    actionUrl: learnUrl,
    actionLabel: 'Start Learning',
    templateParams: [meta.recipientName, meta.courseTitle, learnUrl],
    receipt: {
      orderId: meta.orderId,
      itemTitle: meta.courseTitle,
      amountIdr: meta.amountIdr,
      invoiceUrl,
      paidAt: meta.paidAt.toISOString()
    }
  });
}

export async function checkOrderSettledWithProvider(
  order: typeof orders.$inferSelect
): Promise<{ settled: boolean; providerRef: string | null; grossAmountIdr?: number }> {
  const isSimulatedProvider =
    order.providerRef?.startsWith('midtrans-sim-') ||
    order.providerRef?.startsWith('stripe-sim-');

  if (isSimulatedProvider) {
    if (env.NODE_ENV === 'production') {
      return { settled: false, providerRef: order.providerRef };
    }
    return {
      settled: true,
      providerRef: order.providerRef,
      grossAmountIdr: order.amountIdr
    };
  }

  if (
    order.provider === 'MIDTRANS' &&
    env.MIDTRANS_SERVER_KEY &&
    !env.MIDTRANS_SERVER_KEY.includes('replace-me')
  ) {
    const midtransBaseUrl = env.MIDTRANS_IS_PRODUCTION
      ? 'https://api.midtrans.com'
      : 'https://api.sandbox.midtrans.com';
    const authHeader = Buffer.from(`${env.MIDTRANS_SERVER_KEY}:`).toString('base64');

    const statusRes = await fetchWithTimeoutAndRetry(
      `${midtransBaseUrl}/v2/${order.id}/status`,
      {
        headers: {
          Accept: 'application/json',
          Authorization: `Basic ${authHeader}`
        },
        timeoutMs: 10_000,
        maxRetries: 2
      }
    );

    if (statusRes.ok) {
      const payload = (await statusRes.json()) as {
        transaction_status?: string;
        fraud_status?: string;
        transaction_id?: string;
        gross_amount?: string | number;
      };
      const isSettled =
        payload.transaction_status === 'settlement' ||
        (payload.transaction_status === 'capture' && payload.fraud_status !== 'challenge');

      if (isSettled) {
        const parsedGross =
          payload.gross_amount !== undefined ? Number(payload.gross_amount) : undefined;
        return {
          settled: true,
          providerRef: payload.transaction_id ?? order.providerRef,
          grossAmountIdr:
            parsedGross !== undefined && Number.isFinite(parsedGross)
              ? parsedGross
              : undefined
        };
      }
    }
    return { settled: false, providerRef: order.providerRef };
  }

  if (
    order.provider === 'STRIPE' &&
    order.providerRef?.startsWith('cs_') &&
    env.STRIPE_SECRET_KEY &&
    !env.STRIPE_SECRET_KEY.includes('replace-me')
  ) {
    const sessionRes = await fetchWithTimeoutAndRetry(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(order.providerRef)}`,
      {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`
        },
        timeoutMs: 10_000,
        maxRetries: 2
      }
    );

    if (sessionRes.ok) {
      const payload = (await sessionRes.json()) as {
        id?: string;
        payment_status?: string;
        amount_total?: number;
        currency?: string;
      };
      if (payload.payment_status === 'paid') {
        const grossAmountIdr =
          typeof payload.amount_total === 'number' &&
          payload.currency?.toLowerCase() === 'idr'
            ? Math.round(payload.amount_total / 100)
            : undefined;
        return {
          settled: true,
          providerRef: payload.id ?? order.providerRef,
          grossAmountIdr
        };
      }
    }
  }

  return { settled: false, providerRef: order.providerRef };
}
