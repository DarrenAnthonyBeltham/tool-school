'use client';

import { Button, Input } from '@tool-school/ui';
import { BookOpen, RotateCcw, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { PublicCourseSummary } from '@/lib/api-types';

const LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;

function formatIdr(amount: number): string {
  if (amount <= 0) {
    return 'Free';
  }
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(amount);
}

export function CourseCatalogClient({
  courses,
  initialQuery = '',
  initialCategory = '',
  initialLevel = ''
}: {
  courses: PublicCourseSummary[];
  initialQuery?: string;
  initialCategory?: string;
  initialLevel?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [selectedLevel, setSelectedLevel] = useState(initialLevel);

  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState(null, '', '/courses');
    }
  }, []);

  const categories = useMemo(() => {
    const unique = new Set(courses.map((course) => course.category).filter(Boolean));
    if (selectedCategory) {
      unique.add(selectedCategory);
    }
    return Array.from(unique).sort();
  }, [courses, selectedCategory]);

  const filteredCourses = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return courses.filter((course) => {
      if (selectedCategory && course.category !== selectedCategory) {
        return false;
      }
      if (selectedLevel && course.level !== selectedLevel) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }

      const haystack = [
        course.title,
        course.subtitle ?? '',
        course.category,
        course.level
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(normalizedQuery);
    });
  }, [courses, query, selectedCategory, selectedLevel]);

  const hasActiveFilters = Boolean(query.trim() || selectedCategory || selectedLevel);

  function resetFilters() {
    setQuery('');
    setSelectedCategory('');
    setSelectedLevel('');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center dark:border-zinc-800 dark:bg-zinc-950">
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
          onChange={(event) => setSelectedCategory(event.target.value)}
          className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-800 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <option value="">All Categories</option>
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>

        <select
          aria-label="Difficulty level"
          value={selectedLevel}
          onChange={(event) => setSelectedLevel(event.target.value)}
          className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-800 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <option value="">All Levels</option>
          {LEVELS.map((level) => (
            <option key={level} value={level}>
              {level.charAt(0) + level.slice(1).toLowerCase()}
            </option>
          ))}
        </select>

        {hasActiveFilters && (
          <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>
        )}
      </div>

      {filteredCourses.length === 0 ? (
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
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredCourses.map((course) => (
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
                    {course.level}
                  </span>
                </div>

                <h2 className="text-base font-semibold text-zinc-900 group-hover:text-indigo-600 dark:text-zinc-50 dark:group-hover:text-indigo-400">
                  {course.title}
                </h2>

                {course.subtitle && (
                  <p className="line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">
                    {course.subtitle}
                  </p>
                )}
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-zinc-100 pt-3 text-xs text-zinc-500 dark:border-zinc-900 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5" />
                  {course.chapterCount ?? 0} chapters
                </span>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {formatIdr(course.priceIdr)}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}