import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  trailingSlash: false,
  transpilePackages: ['@tool-school/shared', '@tool-school/ui'],
  images: {
    unoptimized: true
  }
};

export default nextConfig;