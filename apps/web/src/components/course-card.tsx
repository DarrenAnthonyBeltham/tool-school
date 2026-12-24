'use client';

import { Badge } from '@tool-school/ui';
import {
  ArrowUpRight,
  BookOpen,
  Compass,
  Cpu,
  Layers,
  Star,
  Terminal,
  Users,
  Wrench
} from 'lucide-react';
import Link from 'next/link';
import { memo } from 'react';
import type { PublicCourseSummary } from '@/lib/api-types';
import { getCategoryVisualTheme, getInitials } from '@/lib/course-visuals';
import { formatCourseLevel, formatIdr } from '@/lib/format';
import { SpotlightCard } from './motion-primitives';

function CategoryIcon({
  iconKey,
  className
}: {
  iconKey: 'ai' | 'systems' | 'tools' | 'interview';
  className?: string;
}) {
  if (iconKey === 'ai') {
    return <Cpu className={className} />;
  }
  if (iconKey === 'tools') {
    return <Terminal className={className} />;
  }
  if (iconKey === 'interview') {
    return <Compass className={className} />;
  }
  return <Layers className={className} />;
}

function getSpotlightTint(iconKey: 'ai' | 'systems' | 'tools' | 'interview') {
  if (iconKey === 'ai') {
    return 'violet' as const;
  }
  if (iconKey === 'tools') {
    return 'emerald' as const;
  }
  if (iconKey === 'interview') {
    return 'amber' as const;
  }
  return 'sky' as const;
}

export const CourseCard = memo(function CourseCard({
  course
}: {
  course: Pick<
    PublicCourseSummary,
    | 'id'
    | 'slug'
    | 'title'
    | 'summary'
    | 'category'
    | 'level'
    | 'priceIdr'
    | 'creatorName'
  > & {
    chapterCount?: number;
    labCount?: number;
    reviewCount?: number;
    averageRating?: number | null;
    enrolledCount?: number;
  };
}) {
  const theme = getCategoryVisualTheme(course.category);
  const isFree = course.priceIdr <= 0;

  return (
    <SpotlightCard
      tint={getSpotlightTint(theme.iconKey)}
      className="group relative h-full overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-2xs transition-all duration-300 hover:-translate-y-1 hover:border-indigo-400/70 hover:shadow-xl hover:shadow-indigo-950/10 dark:border-zinc-800/90 dark:bg-zinc-900/85 dark:hover:border-indigo-500/50 dark:hover:shadow-indigo-950/40"
    >
      <Link href={`/courses/${course.slug}`} className="flex h-full flex-col justify-between">
        <div>
          <div
            className={`relative flex items-center justify-between gap-2 border-b border-zinc-100 bg-gradient-to-br px-5 py-3.5 dark:border-zinc-800/80 ${theme.bannerGradient}`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3 ${theme.accentBg} ${theme.accentText}`}
              >
                <CategoryIcon iconKey={theme.iconKey} className="h-3.5 w-3.5" />
              </span>
              <span className="truncate text-xs font-medium text-zinc-700 dark:text-zinc-200">
                {course.category}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Badge variant="neutral">{formatCourseLevel(course.level)}</Badge>
              {isFree && <Badge variant="success">FREE</Badge>}
            </div>
          </div>

          <div className="space-y-2.5 p-5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-semibold leading-snug tracking-tight text-zinc-900 transition-colors group-hover:text-indigo-600 dark:text-zinc-50 dark:group-hover:text-indigo-400">
                {course.title}
              </h3>
              <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-zinc-300 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-indigo-500 dark:text-zinc-700 dark:group-hover:text-indigo-400" />
            </div>

            {course.summary && (
              <p className="line-clamp-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                {course.summary}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {course.chapterCount !== undefined && (
                <span className="inline-flex items-center gap-1">
                  <BookOpen className="h-3.5 w-3.5 text-zinc-400" />
                  {course.chapterCount} {course.chapterCount === 1 ? 'chapter' : 'chapters'}
                </span>
              )}
              {(course.labCount ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400">
                  <Wrench className="h-3.5 w-3.5" />
                  {course.labCount} {course.labCount === 1 ? 'lab' : 'labs'}
                </span>
              )}
              {(course.reviewCount ?? 0) > 0 && course.averageRating != null && (
                <span className="inline-flex items-center gap-1 font-medium text-zinc-800 dark:text-zinc-200">
                  <Star
                    className="h-3.5 w-3.5 fill-amber-400 text-amber-400"
                    aria-hidden="true"
                  />
                  {course.averageRating.toFixed(1)}
                  <span className="font-normal text-zinc-400">({course.reviewCount})</span>
                </span>
              )}
              {(course.enrolledCount ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5 text-zinc-400" />
                  {course.enrolledCount}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-zinc-100 bg-zinc-50/50 px-5 py-3.5 dark:border-zinc-800/80 dark:bg-zinc-950/40">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-200/80 font-mono text-[10px] font-semibold text-zinc-700 transition-colors group-hover:bg-indigo-600 group-hover:text-white dark:bg-zinc-800 dark:text-zinc-300">
              {getInitials(course.creatorName)}
            </span>
            <span className="truncate text-xs text-zinc-600 dark:text-zinc-400">
              {course.creatorName}
            </span>
          </div>

          <span
            className={`shrink-0 font-mono text-sm font-semibold ${
              isFree
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-zinc-900 dark:text-zinc-100'
            }`}
          >
            {formatIdr(course.priceIdr)}
          </span>
        </div>
      </Link>
    </SpotlightCard>
  );
});
