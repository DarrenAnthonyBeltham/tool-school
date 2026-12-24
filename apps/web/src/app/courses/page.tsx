import { COURSE_CATEGORIES, courseSortSchema, type CourseSortOption } from '@tool-school/shared';
import { BookOpen } from 'lucide-react';
import { CourseCatalogClient } from '@/components/course-catalog-client';
import { AmbientAurora } from '@/components/motion-primitives';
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
      <section className="relative overflow-hidden border-b border-zinc-200/80 bg-hero-atmosphere dark:border-zinc-800/80">
        <AmbientAurora variant="compact" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-grid-subtle [mask-image:linear-gradient(to_bottom,white,transparent_95%)]"
        />
        <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="animate-hero-enter max-w-2xl space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200/80 bg-white/80 px-3 py-1 font-mono text-[11px] font-medium text-indigo-700 shadow-2xs dark:border-indigo-500/30 dark:bg-zinc-900/80 dark:text-indigo-300">
                <BookOpen className="h-3.5 w-3.5" />
                {pagination.total} Engineering {pagination.total === 1 ? 'Playbook' : 'Playbooks'}
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl dark:text-zinc-50">
                Course Catalog
              </h1>
              <p className="text-sm leading-relaxed text-zinc-600 sm:text-base dark:text-zinc-400">
                Production engineering playbooks grounded in runnable architectures, creator-reviewed
                labs, and cited AI tutoring.
              </p>
            </div>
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
