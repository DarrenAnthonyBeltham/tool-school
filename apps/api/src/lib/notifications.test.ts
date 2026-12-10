import { describe, expect, it } from 'vitest';
import {
  buildChannelIdempotencyKey,
  buildIsoWeekKey,
  buildWhatsappCloudTemplatePayload,
  getWhatsappTemplateName
} from './notifications';
import {
  createPublicInvoiceToken,
  createUnsubscribeToken,
  verifyPublicInvoiceToken,
  verifyUnsubscribeToken
} from './signed-tokens';

describe('Notifications templates, idempotency modes, and signed invoice tokens', () => {
  it('builds Meta WhatsApp Cloud API template payloads instead of freeform text', () => {
    const payload = buildWhatsappCloudTemplatePayload({
      phone: '6281234567890',
      eventType: 'CERTIFICATE_ISSUED',
      templateParams: [
        'Raka Wijaya',
        'Production API Starter Kit',
        'https://toolschool.dev/certificates/TS-2026-AABBCCDDEEFF'
      ]
    });

    expect(payload.messaging_product).toBe('whatsapp');
    expect(payload.type).toBe('template');
    expect(payload.template.name).toBe(getWhatsappTemplateName('CERTIFICATE_ISSUED'));
    expect(payload.template.language.code).toBeTruthy();
    expect(payload.template.components[0]?.type).toBe('body');
    expect(payload.template.components[0]?.parameters).toHaveLength(3);
  });

  it('computes stable ISO week keys for weekly progress nudge deduplication', () => {
    expect(buildIsoWeekKey(new Date('2026-12-09T10:00:00.000Z'))).toBe('2026-W50');
    expect(buildIsoWeekKey(new Date('2026-12-10T10:00:00.000Z'))).toBe('2026-W50');
    expect(buildIsoWeekKey(new Date('2026-12-16T10:00:00.000Z'))).toBe('2026-W51');
  });

  it('separates LOG_ONLY idempotency keys from LIVE provider keys', () => {
    const logKey = buildChannelIdempotencyKey('WELCOME_ENROLLMENT:order-1', 'EMAIL', false);
    const liveKey = buildChannelIdempotencyKey('WELCOME_ENROLLMENT:order-1', 'EMAIL', true);
    expect(logKey).toBe('WELCOME_ENROLLMENT:order-1:EMAIL:LOG_ONLY');
    expect(liveKey).toBe('WELCOME_ENROLLMENT:order-1:EMAIL:LIVE');
    expect(logKey).not.toBe(liveKey);
  });

  it('signs and verifies public invoice tokens and rejects tampered or expired tokens', () => {
    const orderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const token = createPublicInvoiceToken(orderId, 3600);
    expect(verifyPublicInvoiceToken(token)).toEqual({ orderId });

    const tampered = `${token}x`;
    expect(verifyPublicInvoiceToken(tampered)).toBeNull();

    const expiredToken = createPublicInvoiceToken(orderId, -10);
    expect(verifyPublicInvoiceToken(expiredToken)).toBeNull();
  });

  it('signs and verifies one-click unsubscribe tokens with a separate purpose', () => {
    const userId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const token = createUnsubscribeToken(userId, 3600);
    expect(verifyUnsubscribeToken(token)).toEqual({ userId });

    expect(verifyUnsubscribeToken(`${token}x`)).toBeNull();
    expect(verifyUnsubscribeToken(createUnsubscribeToken(userId, -10))).toBeNull();

    // An invoice token must never be accepted as an unsubscribe token.
    const invoiceToken = createPublicInvoiceToken(userId, 3600);
    expect(verifyUnsubscribeToken(invoiceToken)).toBeNull();
  });
});
