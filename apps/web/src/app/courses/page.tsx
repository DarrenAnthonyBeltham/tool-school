import { COURSE_CATEGORIES } from '@tool-school/shared';
import { CourseCatalogClient } from '@/components/course-catalog-client';
import { apiPublicServerFetch } from '@/lib/api-server';
import type { PublicCourseSummary } from '@/lib/api-types';

export const dynamic = 'force-dynamic';

interface CoursesApiResponse {
  items?: PublicCourseSummary[];
  categories?: string[];
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export default async function CoursesCatalogPage({
  searchParams
}: {
  searchParams: Promise<{ q?: string; category?: string; level?: string; page?: string }>;
}) {
  const params = await searchParams;
  const pageNumber = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);

  const apiParams = new URLSearchParams();
  apiParams.set('page', String(pageNumber));
  apiParams.set('limit', '12');
  if (params.q?.trim()) {
    apiParams.set('q', params.q.trim());
  }
  if (params.category?.trim()) {
    apiParams.set('category', params.category.trim());
  }
  if (params.level?.trim()) {
    apiParams.set('level', params.level.trim());
  }

  const [payload, freePayload] = await Promise.all([
    apiPublicServerFetch<CoursesApiResponse>(`/api/courses?${apiParams.toString()}`, {
      tags: ['courses']
    }).catch(() => null),
    apiPublicServerFetch<CoursesApiResponse>('/api/courses?freeOnly=true&limit=1', {
      tags: ['courses']
    }).catch(() => null)
  ]);

  const courses = payload?.items ?? [];
  const freeLeadMagnet = freePayload?.items?.[0] ?? null;
  const categories = payload?.categories ?? [...COURSE_CATEGORIES];
  const pagination = payload?.pagination ?? {
    page: pageNumber,
    limit: 12,
    total: courses.length,
    totalPages: 1
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Course Catalog
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Production engineering courses grounded in runnable architectures and AI-guided labs.
        </p>
      </div>

      <CourseCatalogClient
        courses={courses}
        freeLeadMagnet={freeLeadMagnet}
        categories={categories}
        pagination={pagination}
        initialQuery={params.q ?? ''}
        initialCategory={params.category ?? ''}
        initialLevel={params.level ?? ''}
      />
    </div>
  );
}
