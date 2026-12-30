import { AppError, midtransWebhookBodySchema } from '@tool-school/shared';
import { fetchWithTimeout } from '../http-client';
import { verifyMidtransSignature } from './signature';
import type {
  CheckoutSessionInput,
  CheckoutSessionOutput,
  PaymentProvider,
  VerifiedPaymentOutcome,
  VerifiedWebhookEvent
} from './types';

function mapMidtransOutcome(
  transactionStatus: string,
  fraudStatus?: string
): VerifiedPaymentOutcome {
  if (transactionStatus === 'settlement') {
    return 'PAID';
  }
  if (transactionStatus === 'capture') {
    return fraudStatus === 'challenge' ? 'PENDING' : 'PAID';
  }
  if (
    transactionStatus === 'refund' ||
    transactionStatus === 'partial_refund' ||
    transactionStatus === 'chargeback' ||
    transactionStatus === 'partial_chargeback'
  ) {
    return 'REFUNDED';
  }
  if (transactionStatus === 'expire') {
    return 'EXPIRED';
  }
  if (transactionStatus === 'deny' || transactionStatus === 'cancel' || transactionStatus === 'failure') {
    return 'FAILED';
  }
  return 'PENDING';
}

export class MidtransPaymentProvider implements PaymentProvider {
  public readonly name = 'MIDTRANS' as const;
  private readonly serverKey: string;
  private readonly isProduction: boolean;

  public constructor(config: { serverKey: string; isProduction: boolean }) {
    this.serverKey = config.serverKey;
    this.isProduction = config.isProduction;
  }

  private hasPlaceholderKey(): boolean {
    return this.serverKey.includes('replace-me');
  }

  public async createCheckoutSession(
    input: CheckoutSessionInput
  ): Promise<CheckoutSessionOutput> {
    if (this.hasPlaceholderKey()) {
      if (process.env.NODE_ENV === 'production') {
        throw new AppError(
          'INTERNAL_ERROR',
          500,
          'Midtrans payment provider is not configured for production'
        );
      }
      const providerRef = `midtrans-sim-${input.orderId}`;
      return {
        provider: 'MIDTRANS',
        providerRef,
        checkoutUrl: input.successUrl,
        mode: 'LOCAL_SIMULATION'
      };
    }

    const endpoint = this.isProduction
      ? 'https://app.midtrans.com/snap/v1/transactions'
      : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

    const authToken = Buffer.from(`${this.serverKey}:`).toString('base64');
    const itemId =
      input.courseId ??
      `tool-school-ai-${(input.targetPlanTier ?? 'PRO').toLowerCase()}-${(input.billingCycle ?? 'MONTHLY').toLowerCase()}`;

    const response = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          transaction_details: {
            order_id: input.orderId,
            gross_amount: input.amountIdr
          },
          item_details: [
            {
              id: itemId.slice(0, 50),
              price: input.amountIdr,
              quantity: 1,
              name: input.itemName.slice(0, 50)
            }
          ],
          customer_details: {
            first_name: input.userName,
            email: input.userEmail
          },
          custom_field1: input.userId,
          custom_field2: input.orderType,
          custom_field3: input.courseId ?? `${input.targetPlanTier ?? ''}:${input.billingCycle ?? ''}`,
          callbacks: {
            finish: input.successUrl
          }
        })
      },
      15_000
    );

    if (!response.ok) {
      throw new AppError(
        'INTERNAL_ERROR',
        500,
        `Midtrans sandbox checkout failed with status ${response.status}`
      );
    }

    const data = (await response.json()) as { token?: string; redirect_url?: string };
    if (!data.token || !data.redirect_url) {
      throw new AppError('INTERNAL_ERROR', 500, 'Midtrans response missing redirect_url');
    }

    return {
      provider: 'MIDTRANS',
      providerRef: data.token,
      checkoutUrl: data.redirect_url,
      mode: 'LIVE_SANDBOX'
    };
  }

  public verifyAndParseWebhook(rawBody: string): VerifiedWebhookEvent {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      throw new AppError('VALIDATION_ERROR', 400, 'Webhook payload must be valid JSON');
    }

    const parsed = midtransWebhookBodySchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new AppError('VALIDATION_ERROR', 400, 'Invalid Midtrans webhook payload', {
        fieldErrors: parsed.error.flatten().fieldErrors
      });
    }

    const payload = parsed.data;
    const isSignatureValid = verifyMidtransSignature({
      orderId: payload.order_id,
      statusCode: payload.status_code,
      grossAmount: payload.gross_amount,
      signatureKey: payload.signature_key,
      serverKey: this.serverKey
    });

    if (!isSignatureValid) {
      throw new AppError(
        'PAYMENT_SIGNATURE_INVALID',
        401,
        'Invalid Midtrans webhook HMAC signature'
      );
    }

    const parsedGrossAmount = Number(payload.gross_amount);
    if (!Number.isFinite(parsedGrossAmount) || parsedGrossAmount < 0) {
      throw new AppError('VALIDATION_ERROR', 400, 'Invalid Midtrans gross_amount value');
    }

    const eventId = payload.transaction_id
      ? `midtrans:${payload.transaction_id}:${payload.transaction_status}`
      : `midtrans:${payload.order_id}:${payload.transaction_status}`;

    return {
      provider: 'MIDTRANS',
      eventId,
      eventType: `midtrans.${payload.transaction_status}`,
      orderId: payload.order_id,
      providerRef: payload.transaction_id ?? payload.order_id,
      outcome: mapMidtransOutcome(payload.transaction_status, payload.fraud_status),
      grossAmountIdr: parsedGrossAmount,
      rawPayload: parsedJson as Record<string, unknown>
    };
  }
}
