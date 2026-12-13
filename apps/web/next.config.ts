import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output:
    process.platform === 'win32' && process.env.NEXT_STANDALONE !== 'true'
      ? undefined
      : 'standalone',
  trailingSlash: false,
  transpilePackages: ['@tool-school/shared', '@tool-school/ui'],
  images: {
    unoptimized: true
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