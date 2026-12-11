import type {
  BillingCycle,
  OrderType,
  PaymentProviderName,
  PlanTier
} from '@tool-school/shared';

export interface CheckoutSessionInput {
  orderId: string;
  userId: string;
  userEmail: string;
  userName: string;
  orderType: OrderType;
  courseId: string | null;
  targetPlanTier?: PlanTier | null;
  billingCycle?: BillingCycle | null;
  itemName: string;
  amountIdr: number;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSessionOutput {
  provider: PaymentProviderName;
  providerRef: string;
  checkoutUrl: string;
  mode: 'LIVE_SANDBOX' | 'LOCAL_SIMULATION';
}

export type VerifiedPaymentOutcome = 'PAID' | 'FAILED' | 'EXPIRED' | 'PENDING' | 'REFUNDED';

export interface VerifiedWebhookEvent {
  provider: PaymentProviderName;
  eventId: string;
  eventType: string;
  orderId: string;
  providerRef: string;
  outcome: VerifiedPaymentOutcome;
  grossAmountIdr?: number;
  rawPayload: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  createCheckoutSession(input: CheckoutSessionInput): Promise<CheckoutSessionOutput>;
  verifyAndParseWebhook(
    rawBody: string,
    headers: Headers
  ): VerifiedWebhookEvent;
}
