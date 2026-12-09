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
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../lib/db';
import { getPaymentProvider } from '../lib/payments';
import { invalidateUserBillingCaches } from '../lib/redis';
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

    if (order.status === 'PAID') {
      return;
    }

    if (verified.outcome === 'PAID') {
      const paidAt = new Date();
      await tx
        .update(orders)
        .set({
          status: 'PAID',
          paidAt,
          providerRef: verified.providerRef
        })
        .where(eq(orders.id, order.id));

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
          .select({ creatorId: courses.creatorId })
          .from(courses)
          .where(eq(courses.id, order.courseId))
          .limit(1);

        const course = courseRows[0];
        if (course) {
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
        await tx
          .update(users)
          .set({
            planTier: resolvedTier,
            planBillingCycle: order.billingCycle ?? 'MONTHLY',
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
        .where(eq(orders.id, order.id));
    }
  });

  if (affectedUserId) {
    await invalidateUserBillingCaches(affectedUserId, affectedCourseId);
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
