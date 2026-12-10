import type { MetadataRoute } from 'next';
import { apiPublicServerFetch } from '@/lib/api-server';
import type { CatalogResponse } from '@/lib/api-types';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(
    /\/+$/,
    ''
  );
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${appUrl}/`, lastModified: now, changeFrequency: 'weekly', priority: 1.0 },
    { url: `${appUrl}/courses`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${appUrl}/showcase`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${appUrl}/pricing`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${appUrl}/privacy`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${appUrl}/terms`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${appUrl}/refund`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${appUrl}/contact`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 }
  ];

  const catalog = await apiPublicServerFetch<CatalogResponse>('/api/courses?limit=50', {
    revalidate: 300,
    tags: ['courses']
  }).catch(() => null);

  const courseRoutes: MetadataRoute.Sitemap = (catalog?.items ?? []).map((course) => ({
    url: `${appUrl}/courses/${course.slug}`,
    lastModified: course.createdAt ? new Date(course.createdAt) : now,
    changeFrequency: 'weekly',
    priority: 0.85
  }));

  return [...staticRoutes, ...courseRoutes];
}
