import { COURSE_CATEGORIES, courseSortSchema, type CourseSortOption } from '@tool-school/shared';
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
  searchParams: Promise<{
    q?: string;
    category?: string;
    level?: string;
    sort?: string;
    freeOnly?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;
  const pageNumber = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);
  const parsedSort = courseSortSchema.safeParse(params.sort);
  const sortOption: CourseSortOption = parsedSort.success ? parsedSort.data : 'newest';
  const freeOnly = params.freeOnly === 'true';

  const apiParams = new URLSearchParams();
  apiParams.set('page', String(pageNumber));
  apiParams.set('limit', '12');
  apiParams.set('sort', sortOption);
  if (params.q?.trim()) {
    apiParams.set('q', params.q.trim());
  }
  if (params.category?.trim()) {
    apiParams.set('category', params.category.trim());
  }
  if (params.level?.trim()) {
    apiParams.set('level', params.level.trim());
  }
  if (freeOnly) {
    apiParams.set('freeOnly', 'true');
  }

  const [payload, freePayload] = await Promise.all([
    apiPublicServerFetch<CoursesApiResponse>(`/api/courses?${apiParams.toString()}`, {
      revalidate: 60,
      tags: ['courses']
    }).catch(() => null),
    apiPublicServerFetch<CoursesApiResponse>('/api/courses?freeOnly=true&limit=1', {
      revalidate: 60,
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
    <div className="flex flex-col">
      <section className="border-b border-black/10 bg-[#f8f6f1] dark:border-white/10 dark:bg-[#151618]">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12">
          <div className="animate-hero-enter max-w-2xl space-y-2.5">
            <p className="font-mono text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
              {pagination.total} engineering {pagination.total === 1 ? 'playbook' : 'playbooks'}
            </p>
            <h1 className="font-display text-3xl font-normal tracking-[-0.025em] text-[#1a1917] sm:text-4xl dark:text-[#eceae4]">
              Playbook catalog
            </h1>
            <p className="text-sm leading-relaxed text-[#57534e] sm:text-base dark:text-[#a4a096]">
              Structured technical manuals with runnable architectures, human-reviewed code labs,
              and chapter-cited tutoring.
            </p>
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
        <CourseCatalogClient
          courses={courses}
          freeLeadMagnet={freeLeadMagnet}
          categories={categories}
          pagination={pagination}
          initialQuery={params.q ?? ''}
          initialCategory={params.category ?? ''}
          initialLevel={params.level ?? ''}
          initialSort={sortOption}
          initialFreeOnly={freeOnly}
        />
      </div>
    </div>
  );
}
