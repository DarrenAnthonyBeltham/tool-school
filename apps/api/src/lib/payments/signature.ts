import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export function safeCompareHex(expectedHex: string, actualHex: string): boolean {
  const normalizedExpected = expectedHex.trim().toLowerCase();
  const normalizedActual = actualHex.trim().toLowerCase();

  if (normalizedExpected.length === 0 || normalizedExpected.length !== normalizedActual.length) {
    return false;
  }

  const expectedBuffer = Buffer.from(normalizedExpected, 'utf8');
  const actualBuffer = Buffer.from(normalizedActual, 'utf8');

  if (expectedBuffer.length !== actualBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, actualBuffer);
}

export function computeMidtransSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  serverKey: string;
}): string {
  return createHash('sha512')
    .update(`${params.orderId}${params.statusCode}${params.grossAmount}${params.serverKey}`)
    .digest('hex');
}

export function verifyMidtransSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
  serverKey: string;
}): boolean {
  const expected = computeMidtransSignature({
    orderId: params.orderId,
    statusCode: params.statusCode,
    grossAmount: params.grossAmount,
    serverKey: params.serverKey
  });
  return safeCompareHex(expected, params.signatureKey);
}

export function computeStripeSignatureHeader(
  rawBody: string,
  webhookSecret: string,
  timestampSeconds = Math.floor(Date.now() / 1000)
): string {
  const digest = createHmac('sha256', webhookSecret)
    .update(`${timestampSeconds}.${rawBody}`)
    .digest('hex');
  return `t=${timestampSeconds},v1=${digest}`;
}

export function verifyStripeSignatureHeader(params: {
  rawBody: string;
  signatureHeader: string;
  webhookSecret: string;
  toleranceSeconds?: number;
  nowSeconds?: number;
}): boolean {
  const tolerance = params.toleranceSeconds ?? 300;
  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);

  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of params.signatureHeader.split(',')) {
    const [key, value] = part.split('=');
    if (!key || !value) {
      continue;
    }
    const trimmedKey = key.trim();
    const trimmedValue = value.trim();
    if (trimmedKey === 't') {
      const parsed = Number(trimmedValue);
      if (Number.isFinite(parsed)) {
        timestamp = parsed;
      }
    } else if (trimmedKey === 'v1') {
      signatures.push(trimmedValue);
    }
  }

  if (timestamp === null || signatures.length === 0) {
    return false;
  }

  if (Math.abs(now - timestamp) > tolerance) {
    return false;
  }

  const expectedDigest = createHmac('sha256', params.webhookSecret)
    .update(`${timestamp}.${params.rawBody}`)
    .digest('hex');

  return signatures.some((candidate) => safeCompareHex(expectedDigest, candidate));
}