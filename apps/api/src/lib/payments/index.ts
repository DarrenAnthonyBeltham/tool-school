import type { PaymentProviderName } from '@tool-school/shared';
import { env } from '../../env';
import { MidtransPaymentProvider } from './midtrans';
import { StripePaymentProvider } from './stripe';
import type { PaymentProvider } from './types';

const midtransProvider = new MidtransPaymentProvider({
  serverKey: env.MIDTRANS_SERVER_KEY,
  isProduction: env.MIDTRANS_IS_PRODUCTION
});

const stripeProvider = new StripePaymentProvider({
  secretKey: env.STRIPE_SECRET_KEY,
  webhookSecret: env.STRIPE_WEBHOOK_SECRET
});

export function getPaymentProvider(name?: PaymentProviderName): PaymentProvider {
  const selected = name ?? env.PAYMENT_PROVIDER;
  return selected === 'STRIPE' ? stripeProvider : midtransProvider;
}

export * from './signature';
export * from './types';