'use client';

import { Button, Input } from '@tool-school/ui';
import { RotateCcw, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import {
  buildCleanCoursesHref,
  COURSE_CATEGORIES,
  COURSE_LEVELS
} from '@/lib/course-filters';

export function CourseCatalogFilters({
  initialQuery = '',
  initialCategorySlug = '',
  initialLevelSlug = ''
}: {
  initialQuery?: string;
  initialCategorySlug?: string;
  initialLevelSlug?: string;
}) {
  const router = useRouter();
  const [q, setQ] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategorySlug);
  const [level, setLevel] = useState(initialLevelSlug);

  function applyFilters(next: { q?: string; category?: string; level?: string }) {
    router.replace(buildCleanCoursesHref(next), { scroll: false });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    applyFilters({ q, category, level });
  }

  function handleReset() {
    setQ('');
    setCategory('');
    setLevel('');
    router.replace('/courses', { scroll: false });
  }

  const hasActiveFilters = Boolean(q.trim() || category || level);

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center dark:border-zinc-800 dark:bg-zinc-950"
    >
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
        <Input
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder="Search courses by title, topic, or stack..."
          className="pl-9"
        />
      </div>

      <select
        aria-label="Category"
        value={category}
        onChange={(event) => {
          const nextCategory = event.target.value;
          setCategory(nextCategory);
          applyFilters({ q, category: nextCategory, level });
        }}
        className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-800 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
      >
        <option value="">All Categories</option>
        {COURSE_CATEGORIES.map((item) => (
          <option key={item.slug} value={item.slug}>
            {item.label}
          </option>
        ))}
      </select>

      <select
        aria-label="Difficulty level"
        value={level}
        onChange={(event) => {
          const nextLevel = event.target.value;
          setLevel(nextLevel);
          applyFilters({ q, category, level: nextLevel });
        }}
        className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-800 focus:border-indigo-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
      >
        <option value="">All Levels</option>
        {COURSE_LEVELS.map((item) => (
          <option key={item.slug} value={item.slug}>
            {item.label}
          </option>
        ))}
      </select>

      <div className="flex items-center gap-2">
        <Button type="submit" size="sm">
          Filter
        </Button>
        {hasActiveFilters && (
          <Button type="button" variant="outline" size="sm" onClick={handleReset}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>
        )}
      </div>
    </form>
  );
}