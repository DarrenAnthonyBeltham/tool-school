import { describe, expect, it } from 'vitest';
import { createApp } from './app';

describe('Hono API integration contracts', () => {
  const app = createApp();

  it('returns 200 OK with X-Request-Id on /health and /health/', async () => {
    const res1 = await app.request('/health');
    expect(res1.status).toBe(200);
    expect(res1.headers.get('x-request-id')).toBeTruthy();
    const body1 = (await res1.json()) as { status: string };
    expect(body1.status).toBe('ok');

    const res2 = await app.request('/health/');
    expect(res2.status).toBe(200);
  });

  it('returns structured 404 JSON envelope on unknown routes', async () => {
    const res = await app.request('/api/non-existent-endpoint');
    expect(res.status).toBe(404);
    const body = (await res.json()) as {
      error: { code: string; requestId: string };
    };
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.error.requestId).toBeTruthy();
  });

  it('exposes public multi-tier AI plan catalog on GET /api/billing/plans', async () => {
    const res = await app.request('/api/billing/plans');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      plans: Array<{ tier: string }>;
      comparisonRows: unknown[];
    };
    expect(body.plans.map((p) => p.tier)).toEqual(['FREE', 'PRO', 'MAX']);
    expect(body.comparisonRows.length).toBeGreaterThan(0);
  });

  it('blocks unauthenticated access to studio, billing, checkout, and AI tutor endpoints', async () => {
    const checks = await Promise.all([
      app.request('/api/studio/courses'),
      app.request('/api/billing/overview'),
      app.request('/api/billing/subscription/change', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetPlanTier: 'MAX', billingCycle: 'ANNUAL' })
      }),
      app.request('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderType: 'AI_PRO_SUBSCRIPTION' })
      }),
      app.request('/api/ai/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          messages: [{ role: 'user', content: 'Hello' }]
        })
      }),
      app.request('/api/ai/threads'),
      app.request('/api/ai/threads/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
      app.request('/api/ai/threads/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Renamed thread' })
      }),
      app.request('/api/ai/threads/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', {
        method: 'DELETE'
      }),
      app.request('/api/ai/messages/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: 'up' })
      }),
      app.request('/api/admin/rag/reindex', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: false })
      }),
      app.request('/api/ai/summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          chapterId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
        })
      }),
      app.request('/api/reviews/course/production-api-starter-kit-free-bootcamp', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: 5,
          body: 'Great free lab with clear error handling patterns.'
        })
      }),
      app.request('/api/labs/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/submit', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoUrl: 'https://github.com/example/repo',
          notes: 'Submitted project notes here.',
          checkedItems: []
        })
      }),
      app.request('/api/certificates/mine'),
      app.request('/api/certificates/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseSlug: 'production-api-starter-kit-free-bootcamp' })
      }),
      app.request('/api/notifications/preferences'),
      app.request('/api/notifications/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: 'EMAIL' })
      }),
      app.request('/api/me/become-creator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acceptedTerms: true })
      }),
      app.request('/api/learn/bookmarks'),
      app.request(
        '/api/learn/production-api-starter-kit-free-bootcamp/chapters/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/note',
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isBookmarked: true, contentMd: 'Test note' })
        }
      ),
      app.request('/api/learn/discussions/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: 'Edited discussion post' })
      })
    ]);

    for (const response of checks) {
      expect(response.status).toBe(401);
      const body = (await response.json()) as { error: { code: string } };
      expect(body.error.code).toBe('UNAUTHORIZED');
    }
  });

  it('rejects tampered Midtrans and Stripe payment webhooks with HTTP 401', async () => {
    const midtransRes = await app.request('/api/webhooks/payment?provider=MIDTRANS', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        status_code: '200',
        gross_amount: '249000.00',
        signature_key: 'deadbeef',
        transaction_status: 'settlement'
      })
    });
    expect(midtransRes.status).toBe(401);
    const midtransBody = (await midtransRes.json()) as { error: { code: string } };
    expect(midtransBody.error.code).toBe('PAYMENT_SIGNATURE_INVALID');

    const stripeRes = await app.request('/api/webhooks/payment?provider=STRIPE', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': 't=1700000000,v1=invalid'
      },
      body: JSON.stringify({
        id: 'evt_fake',
        type: 'checkout.session.completed',
        data: { object: { id: 'cs_fake' } }
      })
    });
    expect(stripeRes.status).toBe(401);
    const stripeBody = (await stripeRes.json()) as { error: { code: string } };
    expect(stripeBody.error.code).toBe('PAYMENT_SIGNATURE_INVALID');
  });
});