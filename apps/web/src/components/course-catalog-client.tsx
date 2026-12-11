'use client';

import { COURSE_LEVELS } from '@tool-school/shared';
import { Button, Input } from '@tool-school/ui';
import { ArrowLeft, ArrowRight, BookOpen, RotateCcw, Search, Sparkles, Star, Wrench } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition, type FormEvent } from 'react';
import type { PublicCourseSummary } from '@/lib/api-types';
import { formatCourseLevel, formatIdr } from '@/lib/format';

interface PaginationState {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function CourseCatalogClient({
  courses,
  freeLeadMagnet: initialFreeLeadMagnet = null,
  categories,
  pagination,
  initialQuery = '',
  initialCategory = '',
  initialLevel = ''
}: {
  courses: PublicCourseSummary[];
  freeLeadMagnet?: PublicCourseSummary | null;
  categories: string[];
  pagination: PaginationState;
  initialQuery?: string;
  initialCategory?: string;
  initialLevel?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [selectedLevel, setSelectedLevel] = useState(initialLevel);

  useEffect(() => {
    setQuery(initialQuery);
    setSelectedCategory(initialCategory);
    setSelectedLevel(initialLevel);
  }, [initialQuery, initialCategory, initialLevel]);

  function navigateWithParams(next: {
    q?: string;
    category?: string;
    level?: string;
    page?: number;
  }) {
    const params = new URLSearchParams();
    const qVal = (next.q ?? query).trim();
    const categoryVal = (next.category ?? selectedCategory).trim();
    const levelVal = (next.level ?? selectedLevel).trim();
    const pageVal = next.page ?? 1;

    if (qVal) {
      params.set('q', qVal);
    }
    if (categoryVal) {
      params.set('category', categoryVal);
    }
    if (levelVal) {
      params.set('level', levelVal);
    }
    if (pageVal > 1) {
      params.set('page', String(pageVal));
    }

    const qs = params.toString();
    startTransition(() => {
      router.replace(qs ? `/courses?${qs}` : '/courses', { scroll: false });
    });
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigateWithParams({ q: query, page: 1 });
  }

  function resetFilters() {
    setQuery('');
    setSelectedCategory('');
    setSelectedLevel('');
    startTransition(() => {
      router.replace('/courses', { scroll: false });
    });
  }

  const availableCategories = Array.from(
    new Set([
      ...categories,
      ...courses.map((course) => course.category).filter(Boolean),
      ...(selectedCategory ? [selectedCategory] : [])
    ])
  ).sort();

  const hasActiveFilters = Boolean(
    initialQuery.trim() || initialCategory || initialLevel || query.trim() || selectedCategory || selectedLevel
  );

  const freeLeadMagnet = !hasActiveFilters
    ? initialFreeLeadMagnet ?? courses.find((course) => course.priceIdr <= 0) ?? null
    : null;

  return (
    <div className="space-y-6">
      {freeLeadMagnet && (
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 sm:flex-row sm:items-center dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
              <Sparkles className="h-3 w-3" />
              FREE STARTER LAB · CERTIFICATE INCLUDED
            </span>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
              {freeLeadMagnet.title}
            </h2>
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
              Try Tool School risk-free: ship a real REST API lab, practice with our cited AI Tutor, and claim a verifiable completion certificate at Rp 0.
            </p>
          </div>
          <Button size="sm" asChild className="shrink-0">
            <Link href={`/courses/${freeLeadMagnet.slug}`}>
              Start Free Lab
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      )}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center dark:border-zinc-800 dark:bg-zinc-950"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search courses by title, topic, or stack..."
            className="pl-9"
          />
        </div>

        <select
          aria-label="Category"
          value={selectedCategory}
          onChange={(event) => {
            const nextCategory = event.target.value;
            setSelectedCategory(nextCategory);
            navigateWithParams({ category: nextCategory, page: 1 });
          }}
          className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-800 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <option value="">All Categories</option>
          {availableCategories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>

        <select
          aria-label="Difficulty level"
          value={selectedLevel}
          onChange={(event) => {
            const nextLevel = event.target.value;
            setSelectedLevel(nextLevel);
            navigateWithParams({ level: nextLevel, page: 1 });
          }}
          className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-800 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <option value="">All Levels</option>
          {COURSE_LEVELS.map((level) => (
            <option key={level} value={level}>
              {formatCourseLevel(level)}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-2">
          <Button type="submit" size="sm">
            Search
          </Button>
          {hasActiveFilters && (
            <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
          )}
        </div>
      </form>

      {courses.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-12 text-center dark:border-zinc-800 dark:bg-zinc-950">
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            No courses match the current filters.
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Try clearing your search or switching category and level.
          </p>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={resetFilters}
              className="mt-4"
            >
              Clear all filters
            </Button>
          )}
        </div>
      ) : (
        <>
          <div
            aria-busy={isPending}
            className={`grid gap-5 transition-opacity sm:grid-cols-2 lg:grid-cols-3 ${
              isPending ? 'opacity-60' : 'opacity-100'
            }`}
          >
            {courses.map((course) => (
              <Link
                key={course.id}
                href={`/courses/${course.slug}`}
                className="group flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 shadow-sm transition hover:border-indigo-500/60 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-950"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                      {course.category}
                    </span>
                    <span className="rounded-md border border-zinc-200 px-2 py-0.5 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
                      {formatCourseLevel(course.level)}
                    </span>
                    {course.priceIdr <= 0 && (
                      <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                        FREE
                      </span>
                    )}
                  </div>

                  <h2 className="text-base font-semibold text-zinc-900 group-hover:text-indigo-600 dark:text-zinc-50 dark:group-hover:text-indigo-400">
                    {course.title}
                  </h2>

                  {course.summary && (
                    <p className="line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">
                      {course.summary}
                    </p>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between gap-2 border-t border-zinc-100 pt-3 text-xs text-zinc-500 dark:border-zinc-900 dark:text-zinc-400">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <BookOpen className="h-3.5 w-3.5" />
                      {course.chapterCount} {course.chapterCount === 1 ? 'chapter' : 'chapters'}
                    </span>
                    {(course.labCount ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                        <Wrench className="h-3.5 w-3.5" />
                        {course.labCount} {course.labCount === 1 ? 'lab' : 'labs'}
                      </span>
                    )}
                    {(course.reviewCount ?? 0) > 0 && course.averageRating != null && (
                      <span className="inline-flex items-center gap-1 font-medium text-zinc-700 dark:text-zinc-300">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                        {course.averageRating.toFixed(1)} ({course.reviewCount})
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    {formatIdr(course.priceIdr)}
                  </span>
                </div>
              </Link>
            ))}
          </div>

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-zinc-200 pt-4 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              <span>
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} courses)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pagination.page <= 1}
                  onClick={() => navigateWithParams({ page: pagination.page - 1 })}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => navigateWithParams({ page: pagination.page + 1 })}
                >
                  Next
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
