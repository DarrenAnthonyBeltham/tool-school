'use client';

import { COURSE_LEVELS } from '@tool-school/shared';
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@tool-school/ui';
import { Search, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { formatCourseLevel } from '@/lib/format';

const ALL_OPTION_VALUE = '__all__';

const CATEGORIES = [
  'Applied AI Engineering',
  'Modern Software Engineering',
  'Developer Tools',
  'Technical Interview Prep'
];

export function CatalogFilters({
  initialQuery,
  initialCategory,
  initialLevel
}: {
  initialQuery: string;
  initialCategory: string;
  initialLevel: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(initialQuery);

  function pushParams(updates: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('page');
    for (const [key, value] of Object.entries(updates)) {
      if (value && value.trim().length > 0) {
        params.set(key, value.trim());
      } else {
        params.delete(key);
      }
    }
    const qs = params.toString();
    router.push(qs ? `/courses?${qs}` : '/courses');
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    pushParams({ q: query });
  }

  const hasFilters = Boolean(initialQuery || initialCategory || initialLevel);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <form onSubmit={handleSearch} className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search courses by title, topic, or architecture..."
            className="pl-9"
          />
        </div>

        <div className="sm:w-56">
          <Select
            value={initialCategory || ALL_OPTION_VALUE}
            onValueChange={(value) =>
              pushParams({ category: value === ALL_OPTION_VALUE ? null : value })
            }
          >
            <SelectTrigger aria-label="Filter by category">
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_OPTION_VALUE}>All categories</SelectItem>
              {CATEGORIES.map((category) => (
                <SelectItem key={category} value={category}>
                  {category}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="sm:w-40">
          <Select
            value={initialLevel || ALL_OPTION_VALUE}
            onValueChange={(value) =>
              pushParams({ level: value === ALL_OPTION_VALUE ? null : value })
            }
          >
            <SelectTrigger aria-label="Filter by difficulty">
              <SelectValue placeholder="All levels" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_OPTION_VALUE}>All levels</SelectItem>
              {COURSE_LEVELS.map((level) => (
                <SelectItem key={level} value={level}>
                  {formatCourseLevel(level)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button type="submit">Filter</Button>
        {hasFilters && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setQuery('');
              router.push('/courses');
            }}
          >
            <X className="h-4 w-4" />
            Reset
          </Button>
        )}
      </form>
    </div>
  );
}