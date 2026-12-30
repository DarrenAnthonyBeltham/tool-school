'use client';

import { Badge } from '@tool-school/ui';
import { ArrowUpRight, BookOpen, Star, Users, Wrench } from 'lucide-react';
import Link from 'next/link';
import { memo } from 'react';
import type { PublicCourseSummary } from '@/lib/api-types';
import { getCategoryVisualTheme, getInitials } from '@/lib/course-visuals';
import { formatCourseLevel, formatIdr } from '@/lib/format';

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
    <article className="group h-full overflow-hidden rounded-xl border border-black/10 bg-[#fdfcf9] shadow-[0_1px_2px_rgba(26,25,23,0.05)] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-black/22 dark:border-white/10 dark:bg-[#1b1d20] dark:shadow-none dark:hover:border-white/22">
      <Link href={`/courses/${course.slug}`} className="flex h-full flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 border-b border-black/8 bg-[#f2efe9]/65 px-5 py-3 dark:border-white/8 dark:bg-[#101113]/70">
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${theme.dotColor}`}
              />
              <span className="truncate text-xs font-medium text-[#57534e] dark:text-[#a4a096]">
                {course.category}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Badge variant="neutral">{formatCourseLevel(course.level)}</Badge>
              {isFree && <Badge variant="success">Free</Badge>}
            </div>
          </div>

          <div className="space-y-3 p-5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-medium leading-snug text-[#1a1917] transition-colors group-hover:text-[#1d4ed8] dark:text-[#eceae4] dark:group-hover:text-[#93c5fd]">
                {course.title}
              </h3>
              <ArrowUpRight
                className="mt-0.5 h-4 w-4 shrink-0 text-[#6f6a63] transition-colors group-hover:text-[#1d4ed8] dark:text-[#848078] dark:group-hover:text-[#93c5fd]"
                strokeWidth={1.5}
              />
            </div>

            {course.summary && (
              <p className="line-clamp-2 text-sm leading-relaxed text-[#57534e] dark:text-[#a4a096]">
                {course.summary}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 font-mono text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
              {course.chapterCount !== undefined && (
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen className="h-4 w-4" strokeWidth={1.5} />
                  {course.chapterCount} {course.chapterCount === 1 ? 'chapter' : 'chapters'}
                </span>
              )}
              {(course.labCount ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1.5 text-[#1a1917] dark:text-[#eceae4]">
                  <Wrench className="h-4 w-4 text-[#6f6a63] dark:text-[#848078]" strokeWidth={1.5} />
                  {course.labCount} {course.labCount === 1 ? 'lab' : 'labs'}
                </span>
              )}
              {(course.reviewCount ?? 0) > 0 && course.averageRating != null && (
                <span className="inline-flex items-center gap-1 text-[#1a1917] dark:text-[#eceae4]">
                  <Star
                    className="h-3.5 w-3.5 fill-[#b45309] text-[#b45309] dark:fill-[#f59e0b] dark:text-[#f59e0b]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  {course.averageRating.toFixed(1)}
                  <span className="text-[#6f6a63] dark:text-[#848078]">({course.reviewCount})</span>
                </span>
              )}
              {(course.enrolledCount ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-4 w-4" strokeWidth={1.5} />
                  {course.enrolledCount}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-black/8 bg-[#f2efe9]/40 px-5 py-3 dark:border-white/8 dark:bg-[#101113]/50">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#efeae0] font-mono text-xs font-medium text-[#1a1917] dark:bg-[#24262b] dark:text-[#eceae4]">
              {getInitials(course.creatorName)}
            </span>
            <span className="truncate text-xs text-[#57534e] dark:text-[#a4a096]">
              {course.creatorName}
            </span>
          </div>

          <span
            className={`shrink-0 font-mono text-sm font-medium tabular-nums ${
              isFree
                ? 'text-[#15803d] dark:text-[#4ade80]'
                : 'text-[#1a1917] dark:text-[#eceae4]'
            }`}
          >
            {isFree ? 'Free' : formatIdr(course.priceIdr)}
          </span>
        </div>
      </Link>
    </article>
  );
});
