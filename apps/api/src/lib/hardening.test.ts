import { isSafePublicHttpUrl } from '@tool-school/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { loadEnv } from '../env';
import { fetchWithTimeoutAndRetry } from './http-client';
import {
  beginIdempotentRequest,
  completeIdempotentRequest,
  releaseIdempotentRequest
} from './idempotency';
import { parseGithubRepoUrl } from './lab-precheck';
import { isValidPdfBuffer } from './s3';
import {
  createPublicInvoiceToken,
  createUnsubscribeToken,
  verifyPublicInvoiceToken,
  verifyUnsubscribeToken
} from './signed-tokens';

const BASE_PROD_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://user:strongpass@db.example.com:5432/toolschool',
  BETTER_AUTH_SECRET: 'a-very-strong-production-secret-at-least-32-chars',
  SIGNED_TOKEN_SECRET: 'a-dedicated-production-signed-token-secret-32-chars',
  REVALIDATE_SECRET: 'strong-revalidate-secret-value-123',
  S3_SECRET_ACCESS_KEY: 'strong-s3-secret-key-value',
  PAYMENT_PROVIDER: 'MIDTRANS',
  MIDTRANS_SERVER_KEY: 'SB-Mid-server-real-configured-key',
  MIDTRANS_IS_PRODUCTION: 'false'
};

describe('production env hardening', () => {
  it('accepts valid production secrets and rejects insecure defaults', () => {
    const valid = loadEnv(BASE_PROD_ENV);
    expect(valid.NODE_ENV).toBe('production');
    expect(valid.DB_POOL_MAX).toBe(15);

    expect(() =>
      loadEnv({
        ...BASE_PROD_ENV,
        BETTER_AUTH_SECRET: 'dev-secret-too-short'
      })
    ).toThrow(/BETTER_AUTH_SECRET/);

    expect(() =>
      loadEnv({
        ...BASE_PROD_ENV,
        REVALIDATE_SECRET: 'dev-revalidate-secret-change-me'
      })
    ).toThrow(/REVALIDATE_SECRET/);

    expect(() =>
      loadEnv({
        ...BASE_PROD_ENV,
        S3_SECRET_ACCESS_KEY: 'minioadmin_dev_password'
      })
    ).toThrow(/S3_SECRET_ACCESS_KEY/);

    expect(() =>
      loadEnv({
        ...BASE_PROD_ENV,
        MIDTRANS_IS_PRODUCTION: 'true',
        MIDTRANS_SERVER_KEY: 'SB-Mid-server-replace-me'
      })
    ).toThrow(/MIDTRANS_SERVER_KEY/);

    expect(() =>
      loadEnv({
        ...BASE_PROD_ENV,
        PAYMENT_PROVIDER: 'STRIPE',
        STRIPE_SECRET_KEY: 'sk_test_replace-me',
        STRIPE_WEBHOOK_SECRET: 'whsec_replace-me'
      })
    ).toThrow(/STRIPE_SECRET_KEY/);
  });

  it('allows default secrets in test mode', () => {
    const testEnv = loadEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://localhost:5432/test',
      BETTER_AUTH_SECRET: 'ci-test-secret-must-be-at-least-32-chars'
    });
    expect(testEnv.NODE_ENV).toBe('test');
  });
});

describe('fetchWithTimeoutAndRetry', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('retries retryable 503 responses and succeeds', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    const res = await fetchWithTimeoutAndRetry('https://example.com/status', {
      maxRetries: 2,
      baseDelayMs: 5,
      timeoutMs: 2_000
    });

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry when maxRetries is 0', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('busy', { status: 503 }));

    const res = await fetchWithTimeoutAndRetry('https://example.com/checkout', {
      maxRetries: 0,
      timeoutMs: 2_000
    });

    expect(res.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('aborts when request exceeds timeoutMs', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted.', 'TimeoutError'));
          });
        })
    );

    await expect(
      fetchWithTimeoutAndRetry('https://example.com/slow', {
        timeoutMs: 30,
        maxRetries: 0
      })
    ).rejects.toThrow();
  });
});

describe('idempotency helpers', () => {
  it('acquires, conflicts while in progress, replays after completion, and releases', async () => {
    const scope = `test-${Date.now()}`;
    const key = 'idem-key-123456';

    const first = await beginIdempotentRequest({ scope, key });
    expect(first.state).toBe('ACQUIRED');

    await expect(beginIdempotentRequest({ scope, key })).rejects.toMatchObject({
      statusCode: 409
    });

    await completeIdempotentRequest({
      storageKey: first.storageKey,
      statusCode: 201,
      body: { orderId: 'ord-1' }
    });

    const replay = await beginIdempotentRequest({ scope, key });
    expect(replay.state).toBe('REPLAY');
    if (replay.state === 'REPLAY') {
      expect(replay.statusCode).toBe(201);
      expect(replay.body).toEqual({ orderId: 'ord-1' });
    }

    await releaseIdempotentRequest(first.storageKey);

    const reacquired = await beginIdempotentRequest({ scope, key });
    expect(reacquired.state).toBe('ACQUIRED');
    await releaseIdempotentRequest(reacquired.storageKey);
  });
});

describe('API middleware hardening', () => {
  it('attaches security headers and rejects >512KB payloads with 413', async () => {
    const app = createApp();
    const healthRes = await app.request('/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');

    const hugePayload = JSON.stringify({
      eventName: 'page_view',
      metadata: { blob: 'x'.repeat(600 * 1024) }
    });
    const oversizedRes = await app.request('/api/analytics/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: hugePayload
    });
    expect(oversizedRes.status).toBe(413);
  });
});

describe('P0/P2 security & precheck helpers', () => {
  it('signs and verifies HKDF purpose-scoped tokens and rejects cross-purpose tampering', () => {
    const invoiceToken = createPublicInvoiceToken('ord-123');
    expect(verifyPublicInvoiceToken(invoiceToken)).toEqual({ orderId: 'ord-123' });
    expect(verifyUnsubscribeToken(invoiceToken)).toBeNull();

    const unsubToken = createUnsubscribeToken('usr-456');
    expect(verifyUnsubscribeToken(unsubToken)).toEqual({ userId: 'usr-456' });
    expect(verifyPublicInvoiceToken(unsubToken)).toBeNull();
  });

  it('blocks SSRF/private URLs while allowing public GitHub URLs', () => {
    expect(isSafePublicHttpUrl('https://github.com/tool-school/starter')).toBe(true);
    expect(isSafePublicHttpUrl('http://localhost:4000/admin')).toBe(false);
    expect(isSafePublicHttpUrl('http://127.0.0.1/secret')).toBe(false);
    expect(isSafePublicHttpUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafePublicHttpUrl('http://10.0.0.5/internal')).toBe(false);
    expect(isSafePublicHttpUrl('javascript:alert(1)')).toBe(false);
  });

  it('validates PDF magic bytes and parses GitHub repository URLs', () => {
    expect(isValidPdfBuffer(Buffer.from('%PDF-1.7\n...'))).toBe(true);
    expect(isValidPdfBuffer(Buffer.from('<html>not a pdf</html>'))).toBe(false);

    expect(parseGithubRepoUrl('https://github.com/acme/rag-lab.git')).toEqual({
      owner: 'acme',
      repo: 'rag-lab'
    });
    expect(parseGithubRepoUrl('https://gitlab.com/acme/rag-lab')).toBeNull();
  });
});
