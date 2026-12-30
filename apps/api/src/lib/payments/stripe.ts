import { AppError, stripeWebhookBodySchema } from '@tool-school/shared';
import { fetchWithTimeout } from '../http-client';
import { verifyStripeSignatureHeader } from './signature';
import type {
  CheckoutSessionInput,
  CheckoutSessionOutput,
  PaymentProvider,
  VerifiedPaymentOutcome,
  VerifiedWebhookEvent
} from './types';

function mapStripeOutcome(eventType: string, paymentStatus?: string): VerifiedPaymentOutcome {
  if (eventType === 'checkout.session.completed' && paymentStatus !== 'unpaid') {
    return 'PAID';
  }
  if (eventType === 'checkout.session.async_payment_succeeded') {
    return 'PAID';
  }
  if (eventType === 'charge.refunded' || eventType === 'charge.dispute.created') {
    return 'REFUNDED';
  }
  if (eventType === 'checkout.session.expired') {
    return 'EXPIRED';
  }
  if (eventType === 'checkout.session.async_payment_failed') {
    return 'FAILED';
  }
  return 'PENDING';
}

export class StripePaymentProvider implements PaymentProvider {
  public readonly name = 'STRIPE' as const;
  private readonly secretKey: string;
  private readonly webhookSecret: string;

  public constructor(config: { secretKey: string; webhookSecret: string }) {
    this.secretKey = config.secretKey;
    this.webhookSecret = config.webhookSecret;
  }

  private hasPlaceholderKey(): boolean {
    return (
      this.secretKey.includes('replace-me') || this.secretKey.includes('placeholder')
    );
  }

  public async createCheckoutSession(
    input: CheckoutSessionInput
  ): Promise<CheckoutSessionOutput> {
    if (this.hasPlaceholderKey()) {
      if (process.env.NODE_ENV === 'production') {
        throw new AppError(
          'INTERNAL_ERROR',
          500,
          'Stripe payment provider is not configured for production'
        );
      }
      const providerRef = `stripe-sim-${input.orderId}`;
      return {
        provider: 'STRIPE',
        providerRef,
        checkoutUrl: input.successUrl,
        mode: 'LOCAL_SIMULATION'
      };
    }

    const params = new URLSearchParams();
    params.set('mode', 'payment');
    params.set('success_url', input.successUrl);
    params.set('cancel_url', input.cancelUrl);
    params.set('customer_email', input.userEmail);
    params.set('client_reference_id', input.orderId);
    params.set('line_items[0][price_data][currency]', 'idr');
    params.set('line_items[0][price_data][unit_amount]', String(input.amountIdr * 100));
    params.set('line_items[0][price_data][product_data][name]', input.itemName);
    params.set('line_items[0][quantity]', '1');
    params.set('metadata[orderId]', input.orderId);
    params.set('metadata[userId]', input.userId);
    params.set('metadata[orderType]', input.orderType);
    params.set('payment_intent_data[metadata][orderId]', input.orderId);
    params.set('payment_intent_data[metadata][userId]', input.userId);
    params.set('payment_intent_data[metadata][orderType]', input.orderType);
    if (input.courseId) {
      params.set('metadata[courseId]', input.courseId);
      params.set('payment_intent_data[metadata][courseId]', input.courseId);
    }
    if (input.targetPlanTier) {
      params.set('metadata[targetPlanTier]', input.targetPlanTier);
    }
    if (input.billingCycle) {
      params.set('metadata[billingCycle]', input.billingCycle);
    }

    const response = await fetchWithTimeout(
      'https://api.stripe.com/v1/checkout/sessions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Idempotency-Key': `checkout-${input.orderId}`
        },
        body: params.toString()
      },
      15_000
    );

    if (!response.ok) {
      throw new AppError(
        'INTERNAL_ERROR',
        500,
        `Stripe sandbox checkout failed with status ${response.status}`
      );
    }

    const data = (await response.json()) as { id?: string; url?: string };
    if (!data.id || !data.url) {
      throw new AppError('INTERNAL_ERROR', 500, 'Stripe response missing session url');
    }

    return {
      provider: 'STRIPE',
      providerRef: data.id,
      checkoutUrl: data.url,
      mode: 'LIVE_SANDBOX'
    };
  }

  public verifyAndParseWebhook(rawBody: string, headers: Headers): VerifiedWebhookEvent {
    const signatureHeader = headers.get('stripe-signature');
    if (!signatureHeader) {
      throw new AppError(
        'PAYMENT_SIGNATURE_INVALID',
        401,
        'Missing Stripe-Signature webhook header'
      );
    }

    const isSignatureValid = verifyStripeSignatureHeader({
      rawBody,
      signatureHeader,
      webhookSecret: this.webhookSecret
    });

    if (!isSignatureValid) {
      throw new AppError(
        'PAYMENT_SIGNATURE_INVALID',
        401,
        'Invalid Stripe webhook HMAC signature'
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      throw new AppError('VALIDATION_ERROR', 400, 'Webhook payload must be valid JSON');
    }

    const parsed = stripeWebhookBodySchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new AppError('VALIDATION_ERROR', 400, 'Invalid Stripe webhook payload', {
        fieldErrors: parsed.error.flatten().fieldErrors
      });
    }

    const event = parsed.data;
    const orderId = event.data.object.metadata?.orderId;
    if (!orderId) {
      throw new AppError('VALIDATION_ERROR', 400, 'Stripe webhook metadata missing orderId');
    }

    const grossAmountIdr =
      typeof event.data.object.amount_total === 'number'
        ? event.data.object.amount_total / 100
        : undefined;

    return {
      provider: 'STRIPE',
      eventId: `stripe:${event.id}`,
      eventType: event.type,
      orderId,
      providerRef: event.data.object.id,
      outcome: mapStripeOutcome(event.type, event.data.object.payment_status),
      grossAmountIdr,
      rawPayload: parsedJson as Record<string, unknown>
    };
  }
}
