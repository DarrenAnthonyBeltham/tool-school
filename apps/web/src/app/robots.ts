import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(
    /\/+$/,
    ''
  );

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/courses', '/showcase', '/pricing', '/privacy', '/terms', '/refund', '/contact'],
        disallow: ['/certificates/', '/studio/', '/billing/', '/admin/', '/api/']
      }
    ],
    sitemap: `${appUrl}/sitemap.xml`
  };
}
