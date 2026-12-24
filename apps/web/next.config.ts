import type { NextConfig } from 'next';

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