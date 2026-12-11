import {
  courses,
  creatorPayoutLedger,
  enrollments,
  orders,
  users,
  webhookEvents
} from '@tool-school/db';
import {
  AppError,
  isSubscriptionOrderType,
  paymentProviderSchema,
  resolvePlanTierFromOrder,
  webhookProviderQuerySchema,
  type PaymentProviderName
} from '@tool-school/shared';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { db } from '../lib/db';
import { enqueueLifecycleNotification } from '../lib/notifications';
import { getPaymentProvider } from '../lib/payments';
import { invalidateUserBillingCaches } from '../lib/redis';
import { buildPublicInvoiceUrl } from '../lib/signed-tokens';
import { parseQueryParams } from '../lib/validation';
import type { AppBindings } from '../types';

export const webhookRoutes = new Hono<AppBindings>();

function resolveWebhookProvider(
  queryProvider: PaymentProviderName | undefined,
  headers: Headers
): PaymentProviderName | undefined {
  if (queryProvider) {
    return queryProvider;
  }
  const headerProvider = headers.get('x-payment-provider');
  if (headerProvider) {
    const parsed = paymentProviderSchema.safeParse(headerProvider.toUpperCase());
    if (parsed.success) {
      return parsed.data;
    }
  }
  if (headers.get('stripe-signature')) {
    return 'STRIPE';
  }
  return undefined;
}

webhookRoutes.post('/payment', async (c) => {
  const query = parseQueryParams(c, webhookProviderQuerySchema);
  const providerName = resolveWebhookProvider(query.provider, c.req.raw.headers);
  const provider = getPaymentProvider(providerName);
  const rawBody = await c.req.text();

  const verified = provider.verifyAndParseWebhook(rawBody, c.req.raw.headers);

  const existingEvent = await db
    .select({ id: webhookEvents.id })
    .from(webhookEvents)
    .where(eq(webhookEvents.eventId, verified.eventId))
    .limit(1);

  if (existingEvent[0]) {
    c.get('logger').info(
      { eventId: verified.eventId, orderId: verified.orderId },
      'webhook_event_duplicate_ignored'
    );
    return c.json({ received: true, duplicate: true, eventId: verified.eventId }, 200);
  }

  let affectedUserId: string | null = null;
  let affectedCourseId: string | null = null;
  let settledOrderInfo: {
    orderId: string;
    amountIdr: number;
    paidAt: Date;
    courseTitle: string;
    courseSlug: string;
  } | null = null;

  await db.transaction(async (tx) => {
    const insertedEvent = await tx
      .insert(webhookEvents)
      .values({
        provider: verified.provider,
        eventId: verified.eventId,
        eventType: verified.eventType,
        payloadJson: verified.rawPayload
      })
      .onConflictDoNothing({ target: webhookEvents.eventId })
      .returning({ id: webhookEvents.id });

    if (!insertedEvent[0]) {
      return;
    }

    const orderRows = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, verified.orderId))
      .limit(1);

    const order = orderRows[0];
    if (!order) {
      throw new AppError('NOT_FOUND', 404, `Order ${verified.orderId} not found`);
    }

    affectedUserId = order.userId;
    affectedCourseId = order.courseId;

    if (verified.outcome === 'REFUNDED') {
      const refundedAt = new Date();
      await tx
        .update(orders)
        .set({
          status: 'REFUNDED',
          providerRef: verified.providerRef
        })
        .where(eq(orders.id, order.id));

      if (order.orderType === 'COURSE_PURCHASE' && order.courseId) {
        await tx
          .update(enrollments)
          .set({ status: 'REVOKED' })
          .where(
            and(
              eq(enrollments.userId, order.userId),
              eq(enrollments.courseId, order.courseId)
            )
          );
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
      return;
    }

    if (order.status !== 'PENDING') {
      return;
    }

    if (verified.outcome === 'PAID') {
      if (
        verified.grossAmountIdr !== undefined &&
        Math.abs(verified.grossAmountIdr - order.amountIdr) > 0.001
      ) {
        c.get('logger').warn(
          {
            eventId: verified.eventId,
            orderId: order.id,
            expectedAmountIdr: order.amountIdr,
            receivedAmountIdr: verified.grossAmountIdr
          },
          'webhook_gross_amount_mismatch'
        );
        throw new AppError(
          'VALIDATION_ERROR',
          400,
          `Webhook gross amount (${verified.grossAmountIdr}) does not match order amount (${order.amountIdr})`
        );
      }

      const paidAt = new Date();
      const transitioned = await tx
        .update(orders)
        .set({
          status: 'PAID',
          paidAt,
          providerRef: verified.providerRef
        })
        .where(and(eq(orders.id, order.id), eq(orders.status, 'PENDING')))
        .returning({ id: orders.id });

      if (!transitioned[0]) {
        return;
      }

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
          settledOrderInfo = {
            orderId: order.id,
            amountIdr: order.amountIdr,
            paidAt,
            courseTitle: course.title,
            courseSlug: course.slug
          };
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
    } else if (verified.outcome === 'FAILED' || verified.outcome === 'EXPIRED') {
      await tx
        .update(orders)
        .set({
          status: verified.outcome,
          providerRef: verified.providerRef
        })
        .where(and(eq(orders.id, order.id), eq(orders.status, 'PENDING')));
    }
  });

  if (affectedUserId) {
    await invalidateUserBillingCaches(affectedUserId, affectedCourseId);
    if (settledOrderInfo) {
      const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
      const orderMeta = settledOrderInfo as {
        orderId: string;
        amountIdr: number;
        paidAt: Date;
        courseTitle: string;
        courseSlug: string;
      };
      const learnUrl = `${appUrl}/learn/${orderMeta.courseSlug}`;
      const invoiceUrl = buildPublicInvoiceUrl(orderMeta.orderId);
      await enqueueLifecycleNotification({
        userId: affectedUserId,
        eventType: 'WELCOME_ENROLLMENT',
        idempotencyKey: `WELCOME_ENROLLMENT:${orderMeta.orderId}`,
        subject: `Access Unlocked: ${orderMeta.courseTitle}`,
        textBody: `Your enrollment in ${orderMeta.courseTitle} is confirmed! Read the chapters, submit the hands-on labs for creator review, and earn your verifiable certificate.`,
        actionUrl: learnUrl,
        actionLabel: 'Start Learning',
        templateParams: ['Learner', orderMeta.courseTitle, learnUrl],
        receipt: {
          orderId: orderMeta.orderId,
          itemTitle: orderMeta.courseTitle,
          amountIdr: orderMeta.amountIdr,
          invoiceUrl,
          paidAt: orderMeta.paidAt.toISOString()
        }
      });
    }
  }

  c.get('logger').info(
    {
      eventId: verified.eventId,
      orderId: verified.orderId,
      outcome: verified.outcome
    },
    'webhook_event_processed'
  );

  return c.json(
    {
      received: true,
      duplicate: false,
      eventId: verified.eventId,
      outcome: verified.outcome
    },
    200
  );
});
