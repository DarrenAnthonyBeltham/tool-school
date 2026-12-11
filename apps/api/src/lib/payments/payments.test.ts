import { AppError, calculateOrderFees } from '@tool-school/shared';
import { describe, expect, it } from 'vitest';
import { generateCertificatePdfBuffer } from '../certificate-pdf';
import { generateInvoicePdfBuffer } from '../invoice-pdf';
import { MidtransPaymentProvider } from './midtrans';
import {
  computeMidtransSignature,
  computeStripeSignatureHeader,
  verifyMidtransSignature,
  verifyStripeSignatureHeader
} from './signature';
import { StripePaymentProvider } from './stripe';

describe('Order fee calculation (10% / 90% split)', () => {
  it('splits course purchase amounts cleanly into 10% platform fee and 90% creator net', () => {
    expect(calculateOrderFees(349000, 'COURSE_PURCHASE', 10)).toEqual({
      amountIdr: 349000,
      platformFeeIdr: 34900,
      creatorNetIdr: 314100
    });

    const oddSplit = calculateOrderFees(199999, 'COURSE_PURCHASE', 10);
    expect(oddSplit.platformFeeIdr + oddSplit.creatorNetIdr).toBe(199999);
  });

  it('assigns 100% platform fee and 0 creator net for AI Pro subscriptions', () => {
    expect(calculateOrderFees(149000, 'AI_PRO_SUBSCRIPTION', 10)).toEqual({
      amountIdr: 149000,
      platformFeeIdr: 149000,
      creatorNetIdr: 0
    });
  });
});

describe('Midtrans SHA-512 HMAC verification', () => {
  const serverKey = 'SB-Mid-server-test-key';
  const provider = new MidtransPaymentProvider({ serverKey, isProduction: false });
  const orderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  it('verifies valid Midtrans settlement webhooks', () => {
    const signatureKey = computeMidtransSignature({
      orderId,
      statusCode: '200',
      grossAmount: '249000.00',
      serverKey
    });

    const rawBody = JSON.stringify({
      order_id: orderId,
      status_code: '200',
      gross_amount: '249000.00',
      signature_key: signatureKey,
      transaction_status: 'settlement',
      transaction_id: 'tx-mid-001'
    });

    const verified = provider.verifyAndParseWebhook(rawBody);
    expect(verified.outcome).toBe('PAID');
    expect(verified.eventId).toBe('midtrans:tx-mid-001:settlement');
    expect(verified.orderId).toBe(orderId);
    expect(verified.grossAmountIdr).toBe(249000);
  });

  it('rejects tampered payloads with HTTP 401 PAYMENT_SIGNATURE_INVALID', () => {
    const signatureKey = computeMidtransSignature({
      orderId,
      statusCode: '200',
      grossAmount: '249000.00',
      serverKey
    });

    const tamperedBody = JSON.stringify({
      order_id: orderId,
      status_code: '200',
      gross_amount: '1000.00',
      signature_key: signatureKey,
      transaction_status: 'settlement'
    });

    expect(() => provider.verifyAndParseWebhook(tamperedBody)).toThrowError(AppError);
    expect(
      verifyMidtransSignature({
        orderId,
        statusCode: '200',
        grossAmount: '1000.00',
        signatureKey,
        serverKey
      })
    ).toBe(false);
  });
});

describe('Stripe HMAC-SHA256 verification', () => {
  const webhookSecret = 'whsec_unit_test_secret';
  const provider = new StripePaymentProvider({
    secretKey: 'sk_test_replace-me',
    webhookSecret
  });
  const orderId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  it('verifies valid Stripe checkout.session.completed webhooks', () => {
    const rawBody = JSON.stringify({
      id: 'evt_test_001',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_001',
          payment_status: 'paid',
          amount_total: 14900000,
          metadata: {
            orderId
          }
        }
      }
    });

    const signatureHeader = computeStripeSignatureHeader(rawBody, webhookSecret);
    const headers = new Headers({ 'stripe-signature': signatureHeader });

    const verified = provider.verifyAndParseWebhook(rawBody, headers);
    expect(verified.outcome).toBe('PAID');
    expect(verified.eventId).toBe('stripe:evt_test_001');
    expect(verified.orderId).toBe(orderId);
    expect(verified.grossAmountIdr).toBe(149000);
  });

  it('rejects expired timestamps and wrong signatures', () => {
    const rawBody = '{"id":"evt_expired"}';
    const expiredTimestamp = Math.floor(Date.now() / 1000) - 600;
    const expiredHeader = computeStripeSignatureHeader(
      rawBody,
      webhookSecret,
      expiredTimestamp
    );

    expect(
      verifyStripeSignatureHeader({
        rawBody,
        signatureHeader: expiredHeader,
        webhookSecret
      })
    ).toBe(false);

    expect(() =>
      provider.verifyAndParseWebhook(rawBody, new Headers({ 'stripe-signature': 't=1,v1=deadbeef' }))
    ).toThrowError(AppError);
  });
});

describe('PDF invoice generator', () => {
  it('renders a valid PDF binary starting with %PDF-', async () => {
    const buffer = await generateInvoicePdfBuffer({
      invoiceNumber: 'INV-2026-AAAAAAAA',
      orderId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      customerName: 'Raka Wijaya',
      customerEmail: 'student@toolschool.dev',
      orderType: 'COURSE_PURCHASE',
      itemTitle: 'TypeScript Monorepo Playbook',
      amountIdr: 249000,
      platformFeeIdr: 24900,
      creatorNetIdr: 224100,
      provider: 'MIDTRANS',
      providerRef: 'tx-mid-001',
      paidAt: new Date('2026-12-03T10:00:00.000Z')
    });

    expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(buffer.length).toBeGreaterThan(500);
  });

  it('renders a valid PDF invoice with Indonesian PPN VAT and NPWP when configured', async () => {
    const buffer = await generateInvoicePdfBuffer({
      invoiceNumber: 'INV-2026-BBBBBBBB',
      orderId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      customerName: 'Raka Wijaya',
      customerEmail: 'student@toolschool.dev',
      orderType: 'AI_PRO_SUBSCRIPTION',
      targetPlanTier: 'PRO',
      billingCycle: 'MONTHLY',
      itemTitle: 'Tool School Builder Pro (Monthly)',
      amountIdr: 149000,
      platformFeeIdr: 149000,
      creatorNetIdr: 0,
      provider: 'MIDTRANS',
      providerRef: 'tx-mid-vat-001',
      paidAt: new Date('2026-12-10T10:00:00.000Z'),
      vatPercent: 11,
      companyNpwp: '01.234.567.8-012.000'
    });

    expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(buffer.length).toBeGreaterThan(500);
  });
});

describe('PDF certificate generator', () => {
  it('renders a valid landscape PDF certificate starting with %PDF-', async () => {
    const buffer = await generateCertificatePdfBuffer({
      certificateCode: 'TS-2026-ABCDEF12',
      recipientName: 'Raka Wijaya',
      courseTitle: 'Production API Starter Kit (Free Bootcamp)',
      category: 'Modern Software Engineering',
      level: 'BEGINNER',
      completedChapters: 3,
      completedLabs: 1,
      averageQuizScore: 92,
      issuedAt: new Date('2026-12-09T10:00:00.000Z'),
      verificationUrl: 'https://toolschool.dev/certificates/TS-2026-ABCDEF12'
    });

    expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(buffer.length).toBeGreaterThan(500);
  });
});