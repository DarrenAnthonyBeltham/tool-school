'use client';

import { COURSE_LEVELS, type CourseSortOption } from '@tool-school/shared';
import {
  Badge,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@tool-school/ui';
import {
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Search,
  Sparkles,
  X
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition, type FormEvent } from 'react';
import type { PublicCourseSummary } from '@/lib/api-types';
import { formatCourseLevel } from '@/lib/format';
import { CourseCard } from './course-card';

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
  initialLevel = '',
  initialSort = 'newest',
  initialFreeOnly = false
}: {
  courses: PublicCourseSummary[];
  freeLeadMagnet?: PublicCourseSummary | null;
  categories: string[];
  pagination: PaginationState;
  initialQuery?: string;
  initialCategory?: string;
  initialLevel?: string;
  initialSort?: CourseSortOption;
  initialFreeOnly?: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [selectedLevel, setSelectedLevel] = useState(initialLevel);
  const [selectedSort, setSelectedSort] = useState<CourseSortOption>(initialSort);
  const [freeOnly, setFreeOnly] = useState(initialFreeOnly);

  useEffect(() => {
    setQuery(initialQuery);
    setSelectedCategory(initialCategory);
    setSelectedLevel(initialLevel);
    setSelectedSort(initialSort);
    setFreeOnly(initialFreeOnly);
  }, [initialQuery, initialCategory, initialLevel, initialSort, initialFreeOnly]);

  function navigateWithParams(next: {
    q?: string;
    category?: string;
    level?: string;
    sort?: CourseSortOption;
    freeOnly?: boolean;
    page?: number;
  }) {
    const params = new URLSearchParams();
    const qVal = (next.q ?? query).trim();
    const categoryVal = (next.category ?? selectedCategory).trim();
    const levelVal = (next.level ?? selectedLevel).trim();
    const sortVal = next.sort ?? selectedSort;
    const freeOnlyVal = next.freeOnly ?? freeOnly;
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
    if (sortVal && sortVal !== 'newest') {
      params.set('sort', sortVal);
    }
    if (freeOnlyVal) {
      params.set('freeOnly', 'true');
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
    setSelectedSort('newest');
    setFreeOnly(false);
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
    initialQuery.trim() ||
      initialCategory ||
      initialLevel ||
      initialFreeOnly ||
      initialSort !== 'newest' ||
      query.trim() ||
      selectedCategory ||
      selectedLevel ||
      freeOnly ||
      selectedSort !== 'newest'
  );

  const freeLeadMagnet = !hasActiveFilters
    ? initialFreeLeadMagnet ?? courses.find((course) => course.priceIdr <= 0) ?? null
    : null;

  return (
    <div className="space-y-7">
      {freeLeadMagnet && (
        <div className="shimmer-overlay relative overflow-hidden rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50 via-white to-teal-50/50 p-5 shadow-2xs sm:p-6 dark:border-emerald-500/30 dark:from-emerald-950/35 dark:via-zinc-900 dark:to-teal-950/20">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="max-w-2xl space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success">
                  <Sparkles className="h-3 w-3" />
                  FREE STARTER LAB · CERTIFICATE INCLUDED
                </Badge>
                <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                  Rp 0 · Instant Access
                </span>
              </div>
              <h2 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                {freeLeadMagnet.title}
              </h2>
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                Try Tool School risk-free: ship a real REST API lab, practice with our cited AI
                Tutor, and claim a verifiable completion certificate at Rp 0.
              </p>
            </div>
            <Button
              size="md"
              asChild
              className="shrink-0 bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400"
            >
              <Link href={`/courses/${freeLeadMagnet.slug}`}>
                Start Free Lab
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      )}

      {/* 1-Click Track Pills — horizontal swipe on mobile, wrapped on tablet/desktop */}
      <div
        className="-mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
        role="group"
        aria-label="Filter by track"
      >
        <button
          type="button"
          onClick={() => {
            setSelectedCategory('');
            navigateWithParams({ category: '', page: 1 });
          }}
          className={`shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${
            !selectedCategory
              ? 'bg-zinc-900 text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-950'
              : 'border border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700'
          }`}
        >
          All Tracks
        </button>
        {availableCategories.map((category) => {
          const active = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => {
                const nextCat = active ? '' : category;
                setSelectedCategory(nextCat);
                navigateWithParams({ category: nextCat, page: 1 });
              }}
              className={`shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${
                active
                  ? 'bg-indigo-600 text-white shadow-xs shadow-indigo-600/20 dark:bg-indigo-500'
                  : 'border border-zinc-200 bg-white text-zinc-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-indigo-500/40 dark:hover:text-indigo-300'
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>

      {/* Search & Controls Toolbar — clean grid on mobile/tablet, inline bar on desktop */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-col gap-3 rounded-2xl border border-zinc-200/90 bg-white p-3.5 shadow-xs lg:flex-row lg:items-center dark:border-zinc-800/90 dark:bg-zinc-900/85"
      >
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search playbooks by title, stack, or concept..."
            className="pl-9 pr-8"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search query"
              onClick={() => {
                setQuery('');
                navigateWithParams({ q: '', page: 1 });
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:flex lg:shrink-0 lg:items-center lg:gap-2">
          <Select
            value={selectedLevel || 'ALL'}
            onValueChange={(value) => {
              const nextLevel = value === 'ALL' ? '' : value;
              setSelectedLevel(nextLevel);
              navigateWithParams({ level: nextLevel, page: 1 });
            }}
          >
            <SelectTrigger
              aria-label="Difficulty level"
              className="w-full text-xs font-medium lg:w-36"
            >
              <SelectValue placeholder="All Levels" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Levels</SelectItem>
              {COURSE_LEVELS.map((level) => (
                <SelectItem key={level} value={level}>
                  {formatCourseLevel(level)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={selectedSort}
            onValueChange={(value) => {
              const nextSort = value as CourseSortOption;
              setSelectedSort(nextSort);
              navigateWithParams({ sort: nextSort, page: 1 });
            }}
          >
            <SelectTrigger
              aria-label="Sort courses"
              className="w-full text-xs font-medium lg:w-44"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Sort: Newest</SelectItem>
              <SelectItem value="popular">Sort: Most Enrolled</SelectItem>
              <SelectItem value="rating">Sort: Highest Rated</SelectItem>
              <SelectItem value="price_asc">Price: Low to High</SelectItem>
              <SelectItem value="price_desc">Price: High to Low</SelectItem>
            </SelectContent>
          </Select>

          <label
            className={`inline-flex h-9 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors lg:w-auto ${
              freeOnly
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'border-zinc-200/90 bg-zinc-50/70 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300'
            }`}
          >
            <input
              type="checkbox"
              checked={freeOnly}
              onChange={(event) => {
                const nextFree = event.target.checked;
                setFreeOnly(nextFree);
                navigateWithParams({ freeOnly: nextFree, page: 1 });
              }}
              className="h-3.5 w-3.5 rounded border-zinc-300 accent-emerald-600"
            />
            Free only
          </label>

          <div className="flex items-center gap-1.5">
            <Button type="submit" size="sm" className="h-9 flex-1 lg:flex-none">
              Search
            </Button>

            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                aria-label="Reset filters"
                className="h-9 shrink-0 px-2.5"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Reset</span>
              </Button>
            )}
          </div>
        </div>
      </form>

      {/* Results meta bar */}
      <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
        <span>
          Showing <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{courses.length}</strong> of{' '}
          <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{pagination.total}</strong>{' '}
          {pagination.total === 1 ? 'playbook' : 'playbooks'}
          {selectedCategory ? ` in ${selectedCategory}` : ''}
        </span>
        {isPending && <span className="font-mono text-indigo-600 dark:text-indigo-400">Updating...</span>}
      </div>

      {courses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-14 text-center dark:border-zinc-800 dark:bg-zinc-900/50">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-100 text-zinc-400 dark:bg-zinc-800">
            <Search className="h-5 w-5" />
          </div>
          <p className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
            No playbooks match these filters
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Try clearing your search term, switching tracks, or toggling off the Free-only filter.
          </p>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={resetFilters}
              className="mt-5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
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
            {courses.map((course, idx) =>
              idx >= 3 ? (
                <div key={course.id} className="cv-auto-card h-full">
                  <CourseCard course={course} />
                </div>
              ) : (
                <CourseCard key={course.id} course={course} />
              )
            )}
          </div>

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-zinc-200/80 pt-5 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              <span className="font-mono">
                Page {pagination.page} of {pagination.totalPages} · {pagination.total} total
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
