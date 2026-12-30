import { orders, webhookEvents } from '@tool-school/db';
import {
  AppError,
  paymentProviderSchema,
  webhookProviderQuerySchema,
  type PaymentProviderName
} from '@tool-school/shared';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../lib/db';
import { withDbRetry } from '../lib/db-retry';
import { getPaymentProvider } from '../lib/payments';
import { invalidateUserBillingCaches } from '../lib/redis';
import { parseQueryParams } from '../lib/validation';
import {
  failOrExpirePendingOrderInTx,
  refundOrderInTx,
  runPostSettlementSideEffects,
  settlePendingOrderInTx,
  type SettleOrderResult
} from '../services/order-settlement';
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
  let settlementResult: SettleOrderResult | null = null;
  let insertedThisRun = false;

  await withDbRetry(
    () => {
      affectedUserId = null;
      affectedCourseId = null;
      settlementResult = null;
      insertedThisRun = false;

      return db.transaction(async (tx) => {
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
        insertedThisRun = true;

        const orderRows = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, verified.orderId))
          .for('update')
          .limit(1);

        const order = orderRows[0];
        if (!order) {
          throw new AppError('NOT_FOUND', 404, `Order ${verified.orderId} not found`);
        }

        affectedUserId = order.userId;
        affectedCourseId = order.courseId;

        if (verified.outcome === 'REFUNDED') {
          await refundOrderInTx(tx, {
            order,
            providerRef: verified.providerRef
          });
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

          settlementResult = await settlePendingOrderInTx(tx, {
            order,
            providerRef: verified.providerRef,
            expectedGrossAmountIdr: verified.grossAmountIdr
          });
        } else if (verified.outcome === 'FAILED' || verified.outcome === 'EXPIRED') {
          await failOrExpirePendingOrderInTx(tx, {
            orderId: order.id,
            nextStatus: verified.outcome,
            providerRef: verified.providerRef,
            refundPromoUsage: true
          });
        }
      });
    },
    { operation: 'webhook_payment_settlement' }
  );

  if (settlementResult) {
    await runPostSettlementSideEffects(settlementResult);
  } else if (affectedUserId) {
    await invalidateUserBillingCaches(affectedUserId, affectedCourseId);
  }

  c.get('logger').info(
    {
      eventId: verified.eventId,
      orderId: verified.orderId,
      outcome: verified.outcome,
      duplicate: !insertedThisRun
    },
    'webhook_event_processed'
  );

  return c.json(
    {
      received: true,
      duplicate: !insertedThisRun,
      eventId: verified.eventId,
      outcome: verified.outcome
    },
    200
  );
});
