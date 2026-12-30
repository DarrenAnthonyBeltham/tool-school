import { resolveAllowed3dNodes } from '@tool-school/ai';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../env';
import { errorHandler } from '../middleware/error-handler';
import { requestContextMiddleware } from '../middleware/request-context';
import type { AppBindings } from '../types';
import { parseGithubRepoUrl } from './lab-precheck';
import { extractClientIp } from './rate-limit';

describe('security review regression guards', () => {
  it('blocks GitHub repo URL path traversal segments (., .., empty after .git)', () => {
    expect(parseGithubRepoUrl('https://github.com/../meta')).toBeNull();
    expect(parseGithubRepoUrl('https://github.com/org/..')).toBeNull();
    expect(parseGithubRepoUrl('https://github.com/./repo')).toBeNull();
    expect(parseGithubRepoUrl('https://github.com/org/.git')).toBeNull();
    expect(parseGithubRepoUrl('https://github.com/org/..git')).toBeNull();
    expect(parseGithubRepoUrl('https://github.com/toolschool/api-starter.git')).toEqual({
      owner: 'toolschool',
      repo: 'api-starter'
    });
  });

  it('ignores spoofed CF-Connecting-IP by default and prefers X-Real-Ip / right-most XFF hop', () => {
    const spoofed = new Headers({
      'cf-connecting-ip': '1.2.3.4',
      'x-real-ip': '198.51.100.20',
      'x-forwarded-for': '203.0.113.9, 198.51.100.20'
    });
    expect(extractClientIp(spoofed)).toBe('198.51.100.20');

    const xffOnly = new Headers({
      'cf-connecting-ip': '1.2.3.4',
      'x-forwarded-for': '203.0.113.9, 198.51.100.44'
    });
    expect(extractClientIp(xffOnly)).toBe('198.51.100.44');
  });

  it('rejects placeholder Midtrans key in production even when MIDTRANS_IS_PRODUCTION is false', () => {
    const baseProdEnv: NodeJS.ProcessEnv = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/app',
      BETTER_AUTH_SECRET: 'a-very-strong-production-secret-at-least-32-chars',
      REVALIDATE_SECRET: 'a-very-strong-revalidate-secret-at-least-32',
      S3_SECRET_ACCESS_KEY: 'real-s3-secret-key-for-prod',
      PAYMENT_PROVIDER: 'MIDTRANS',
      MIDTRANS_IS_PRODUCTION: 'false',
      MIDTRANS_SERVER_KEY: 'SB-Mid-server-replace-me'
    };

    expect(() => loadEnv(baseProdEnv)).toThrow(/MIDTRANS_SERVER_KEY/);

    expect(() =>
      loadEnv({
        ...baseProdEnv,
        MIDTRANS_SERVER_KEY: 'Mid-server-live-abc123456',
        SIGNED_TOKEN_SECRET: 'dev-signed-token-secret-should-fail-in-prod-32'
      })
    ).toThrow(/SIGNED_TOKEN_SECRET/);
  });

  it('resolves whitelisted nodes for system-architecture even when visibleNodeIds is omitted', () => {
    const nodes = resolveAllowed3dNodes('system-architecture');
    expect(nodes).toContain('caddy-proxy');
    expect(nodes).toContain('pgvector-db');
    expect(nodes.length).toBeGreaterThanOrEqual(6);
  });

  it('preserves Hono HTTPException 504 timeout responses in errorHandler instead of returning 500', async () => {
    const app = new Hono<AppBindings>();
    app.use('*', requestContextMiddleware);
    app.get('/slow', (c) => {
      throw new HTTPException(504, {
        message: 'Timed out',
        res: c.json(
          {
            error: {
              code: 'INTERNAL_ERROR',
              message: 'The request timed out before completing. Please retry.',
              requestId: c.get('requestId')
            }
          },
          504
        )
      });
    });
    app.onError(errorHandler);

    const res = await app.request('/slow');
    expect(res.status).toBe(504);
    const body = (await res.json()) as { error?: { message?: string } };
    expect(body.error?.message).toMatch(/timed out/i);
  });
});
