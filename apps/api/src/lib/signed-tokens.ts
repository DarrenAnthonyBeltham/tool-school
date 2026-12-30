import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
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

export interface CertificateProofPayload {
  certificateCode: string;
  recipientName: string;
  courseTitle: string;
  issuedAtIso: string;
  purpose: 'certificate';
}

const DEFAULT_INVOICE_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const DEFAULT_UNSUBSCRIBE_TOKEN_TTL_SECONDS = 365 * 24 * 60 * 60;

const derivedKeyCache = new Map<string, Buffer>();

function getDerivedPurposeKey(purpose: string): Buffer {
  const cached = derivedKeyCache.get(purpose);
  if (cached) {
    return cached;
  }
  const baseSecret = env.SIGNED_TOKEN_SECRET ?? env.BETTER_AUTH_SECRET;
  const derived = Buffer.from(
    hkdfSync('sha256', baseSecret, '', `tool-school:signed-token:${purpose}`, 32)
  );
  derivedKeyCache.set(purpose, derived);
  return derived;
}

function signPayload(purpose: string, encodedPayload: string): string {
  return createHmac('sha256', getDerivedPurposeKey(purpose))
    .update(`${purpose}:${encodedPayload}`)
    .digest('base64url');
}

function signLegacyPayload(purpose: string, encodedPayload: string): string {
  return createHmac('sha256', env.BETTER_AUTH_SECRET)
    .update(`${purpose}:${encodedPayload}`)
    .digest('base64url');
}

function constantTimeEquals(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  return aBuf.length === bBuf.length && timingSafeEqual(aBuf, bBuf);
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
  const validDerived = constantTimeEquals(providedSig, expectedSig);
  const validLegacy =
    !validDerived &&
    env.NODE_ENV !== 'production' &&
    !env.SIGNED_TOKEN_SECRET &&
    constantTimeEquals(providedSig, signLegacyPayload(params.purpose, encoded));

  if (!validDerived && !validLegacy) {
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

export function signCertificateProof(payload: Omit<CertificateProofPayload, 'purpose'>): {
  algorithm: 'HMAC-SHA256-HKDF';
  payloadDigest: string;
  signature: string;
} {
  const canonical: CertificateProofPayload = {
    certificateCode: payload.certificateCode.trim().toUpperCase(),
    recipientName: payload.recipientName,
    courseTitle: payload.courseTitle,
    issuedAtIso: payload.issuedAtIso,
    purpose: 'certificate'
  };
  const encoded = Buffer.from(JSON.stringify(canonical), 'utf8').toString('base64url');
  const payloadDigest = createHmac('sha256', getDerivedPurposeKey('certificate-digest'))
    .update(encoded)
    .digest('hex');
  const signature = signPayload('certificate', encoded);
  return {
    algorithm: 'HMAC-SHA256-HKDF',
    payloadDigest,
    signature
  };
}
