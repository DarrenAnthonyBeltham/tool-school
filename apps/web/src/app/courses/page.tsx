import { CourseCatalogClient } from '@/components/course-catalog-client';
import { apiPublicServerFetch } from '@/lib/api-server';
import type { PublicCourseSummary } from '@/lib/api-types';

export const dynamic = 'force-dynamic';

type CoursesApiResponse =
  | PublicCourseSummary[]
  | {
      courses?: PublicCourseSummary[];
      items?: PublicCourseSummary[];
      data?: PublicCourseSummary[];
    };

function extractCourses(payload: CoursesApiResponse | null | undefined): PublicCourseSummary[] {
  if (!payload) {
    return [];
  }
  if (Array.isArray(payload)) {
    return payload;
  }
  return payload.courses ?? payload.items ?? payload.data ?? [];
}

export default async function CoursesCatalogPage({
  searchParams
}: {
  searchParams: Promise<{ q?: string; category?: string; level?: string }>;
}) {
  const params = await searchParams;
  const payload = await apiPublicServerFetch<CoursesApiResponse>('/api/courses', {
    tags: ['courses']
  });
  const courses = extractCourses(payload);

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
        initialQuery={params.q ?? ''}
        initialCategory={params.category ?? ''}
        initialLevel={params.level ?? ''}
      />
    </div>
  );
}