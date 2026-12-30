import type { NextConfig } from 'next';

function extractOrigin(url: string | undefined): string | null {
  if (!url?.trim()) {
    return null;
  }
  try {
    return new URL(url.trim()).origin;
  } catch {
    return null;
  }
}

function buildContentSecurityPolicy(): string {
  const isDev = process.env.NODE_ENV !== 'production';
  const apiOrigin = extractOrigin(process.env.NEXT_PUBLIC_API_URL);
  const plausibleOrigin = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN
    ? extractOrigin(
        process.env.NEXT_PUBLIC_PLAUSIBLE_SCRIPT_URL ??
          'https://plausible.io/js/script.tagged-events.js'
      )
    : null;
  const sentryOrigin = extractOrigin(process.env.NEXT_PUBLIC_SENTRY_DSN);
  const s3Origin = extractOrigin(process.env.NEXT_PUBLIC_S3_ORIGIN);

  const scriptSrc = ["'self'", "'unsafe-inline'"];
  if (isDev) {
    scriptSrc.push("'unsafe-eval'");
  }
  if (plausibleOrigin) {
    scriptSrc.push(plausibleOrigin);
  }

  const connectSrc = ["'self'"];
  if (apiOrigin) {
    connectSrc.push(apiOrigin);
  }
  if (s3Origin) {
    connectSrc.push(s3Origin);
  }
  if (plausibleOrigin) {
    connectSrc.push(plausibleOrigin);
  }
  if (sentryOrigin) {
    connectSrc.push(sentryOrigin);
  }
  if (isDev) {
    connectSrc.push('http://localhost:4000', 'http://localhost:9000', 'ws://localhost:3000');
  }

  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(' ')}`,
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src ${connectSrc.join(' ')}`,
    "frame-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'"
  ].join('; ');
}

const nextConfig: NextConfig = {
  output:
    process.platform === 'win32' && process.env.NEXT_STANDALONE !== 'true'
      ? undefined
      : 'standalone',
  compress: true,
  poweredByHeader: false,
  trailingSlash: false,
  transpilePackages: ['@tool-school/shared', '@tool-school/ui'],
  experimental: {
    optimizePackageImports: [
      'lucide-react',
      '@tool-school/ui',
      '@tool-school/shared',
      '@tanstack/react-query'
    ]
  },
  images: {
    unoptimized: true
  },
  async headers() {
    return [
      {
        source: '/(icon.svg|apple-icon.png)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable'
          }
        ]
      },
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: buildContentSecurityPolicy() },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()'
          }
        ]
      }
    ];
  },
  async rewrites() {
    const internalApiUrl = process.env.INTERNAL_API_URL?.replace(/\/+$/, '');
    if (!internalApiUrl) {
      return [];
    }
    return {
      beforeFiles: [],
      afterFiles: [
        {
          source: '/api/:path*',
          destination: `${internalApiUrl}/api/:path*`
        }
      ],
      fallback: []
    };
  }
};

export default nextConfig;