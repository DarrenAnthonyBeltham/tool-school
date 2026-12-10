import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../env';

interface PublicInvoiceTokenPayload {
  orderId: string;
  purpose: 'invoice';
  exp: number;
}

interface UnsubscribeTokenPayload {
  userId: string;
  purpose: 'unsubscribe';
  exp: number;
}

const DEFAULT_INVOICE_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const DEFAULT_UNSUBSCRIBE_TOKEN_TTL_SECONDS = 365 * 24 * 60 * 60;

function signPayload(purpose: string, encodedPayload: string): string {
  return createHmac('sha256', env.BETTER_AUTH_SECRET)
    .update(`${purpose}:${encodedPayload}`)
    .digest('base64url');
}

function verifySignedPayload<T extends { purpose: string; exp: number }>(params: {
  token: string;
  purpose: T['purpose'];
  nowSeconds?: number;
}): T | null {
  const parts = params.token.split('.');
  if (parts.length !== 2) {
    return null;
  }

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) {
    return null;
  }

  const expectedSig = signPayload(params.purpose, encoded);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  const nowSeconds = params.nowSeconds ?? Math.floor(Date.now() / 1000);

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<T>;

    if (
      parsed.purpose !== params.purpose ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= nowSeconds
    ) {
      return null;
    }

    return parsed as T;
  } catch {
    return null;
  }
}

export function createPublicInvoiceToken(
  orderId: string,
  ttlSeconds: number = DEFAULT_INVOICE_TOKEN_TTL_SECONDS
): string {
  const payload: PublicInvoiceTokenPayload = {
    orderId,
    purpose: 'invoice',
    exp: Math.floor(Date.now() / 1000) + ttlSeconds
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signPayload('invoice', encoded);
  return `${encoded}.${signature}`;
}

export function verifyPublicInvoiceToken(
  token: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): { orderId: string } | null {
  const parsed = verifySignedPayload<PublicInvoiceTokenPayload>({
    token,
    purpose: 'invoice',
    nowSeconds
  });
  if (!parsed || typeof parsed.orderId !== 'string') {
    return null;
  }
  return { orderId: parsed.orderId };
}

export function buildPublicInvoiceUrl(orderId: string): string {
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  const token = createPublicInvoiceToken(orderId);
  return `${appUrl}/api/billing/invoices/public/${token}`;
}

export function createUnsubscribeToken(
  userId: string,
  ttlSeconds: number = DEFAULT_UNSUBSCRIBE_TOKEN_TTL_SECONDS
): string {
  const payload: UnsubscribeTokenPayload = {
    userId,
    purpose: 'unsubscribe',
    exp: Math.floor(Date.now() / 1000) + ttlSeconds
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signPayload('unsubscribe', encoded);
  return `${encoded}.${signature}`;
}

export function verifyUnsubscribeToken(
  token: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): { userId: string } | null {
  const parsed = verifySignedPayload<UnsubscribeTokenPayload>({
    token,
    purpose: 'unsubscribe',
    nowSeconds
  });
  if (!parsed || typeof parsed.userId !== 'string') {
    return null;
  }
  return { userId: parsed.userId };
}

export function buildUnsubscribeUrl(userId: string): string {
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  const token = createUnsubscribeToken(userId);
  return `${appUrl}/api/notifications/unsubscribe/${token}`;
}
