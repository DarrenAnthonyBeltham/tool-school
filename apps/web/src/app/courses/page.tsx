import { Badge, Button, Card, CardFooter, CardHeader, CardTitle } from '@tool-school/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CatalogFilters } from '@/components/catalog-filters';
import { apiPublicServerFetch } from '@/lib/api-server';
import type { CatalogResponse } from '@/lib/api-types';
import { formatCourseLevel, formatIdr } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Course Catalog',
  description:
    'Explore interactive engineering courses and technical playbooks across Modern Software Engineering, Developer Tools, and Applied AI.'
};

export default async function CoursesCatalogPage({
  searchParams
}: {
  searchParams: Promise<{ q?: string; category?: string; level?: string; page?: string }>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  if (params.q) query.set('q', params.q);
  if (params.category) query.set('category', params.category);
  if (params.level) query.set('level', params.level);
  if (params.page) query.set('page', params.page);

  const qs = query.toString();
  const catalog = await apiPublicServerFetch<CatalogResponse>(
    qs ? `/api/courses?${qs}` : '/api/courses',
    { revalidate: 60, tags: ['courses'] }
  );

  const items = catalog?.items ?? [];
  const pagination = catalog?.pagination ?? { page: 1, limit: 12, total: 0, totalPages: 0 };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Course & Playbook Catalog
        </h1>
        <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
          {pagination.total} published courses available with free preview chapters and course-scoped AI tutoring.
        </p>
      </div>

      <CatalogFilters
        initialQuery={params.q ?? ''}
        initialCategory={params.category ?? ''}
        initialLevel={params.level ?? ''}
      />

      {items.length === 0 ? (
        <div className="mt-10 rounded-xl border border-dashed border-zinc-300 bg-white p-12 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-base font-medium text-zinc-900 dark:text-zinc-100">
            No courses matched your filters
          </p>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Clear your search terms or try another engineering track.
          </p>
          <Button variant="outline" className="mt-4" asChild>
            <Link href="/courses">Show all courses</Link>
          </Button>
        </div>
      ) : (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((course) => (
            <Card key={course.id} className="flex flex-col justify-between transition-colors hover:border-zinc-300 dark:hover:border-zinc-700">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="neutral">{course.category}</Badge>
                  <Badge variant="accent">{formatCourseLevel(course.level)}</Badge>
                </div>
                <CardTitle className="mt-3 text-lg">
                  <Link href={`/courses/${course.slug}`} className="hover:text-indigo-600 dark:hover:text-indigo-400">
                    {course.title}
                  </Link>
                </CardTitle>
                <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {course.summary}
                </p>
              </CardHeader>
              <CardFooter className="border-t border-zinc-100 pt-4 dark:border-zinc-800">
                <div className="flex flex-col">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    By {course.creatorName}
                  </span>
                  <span className="font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                    {formatIdr(course.priceIdr)}
                  </span>
                </div>
                <Button size="sm" variant="outline" asChild>
                  <Link href={`/courses/${course.slug}`}>View course</Link>
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}