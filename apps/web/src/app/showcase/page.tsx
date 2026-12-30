import {
  COURSE_CATEGORIES,
  COURSE_LEVELS,
  courseLevelSchema,
  type CourseLevel
} from '@tool-school/shared';
import { Badge, Button, Card, CardContent, CardFooter, CardHeader, CardTitle } from '@tool-school/ui';
import { ArrowRight, Award, CheckCircle2, ExternalLink, GitBranch } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { MotionReveal } from '@/components/motion-primitives';
import { apiPublicServerFetch } from '@/lib/api-server';
import { getCategoryVisualTheme, getInitials } from '@/lib/course-visuals';
import { formatCourseLevel, formatDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Proof-of-Work Lab Showcase',
  description:
    'Creator-verified hands-on engineering projects built and shipped by Tool School learners.'
};

interface ShowcaseItem {
  id: string;
  labTitle: string;
  labSummary: string;
  courseSlug: string;
  courseTitle: string;
  courseCategory: string;
  courseLevel: CourseLevel;
  builderUserId?: string;
  builderName: string;
  repoUrl: string;
  liveUrl: string | null;
  reviewedAt: string | null;
}

export default async function LabShowcasePage({
  searchParams
}: {
  searchParams: Promise<{ category?: string; level?: string }>;
}) {
  const params = await searchParams;
  const selectedCategory = params.category?.trim() ?? '';
  const parsedLevel = courseLevelSchema.safeParse(params.level);
  const selectedLevel = parsedLevel.success ? parsedLevel.data : '';

  const apiParams = new URLSearchParams({ limit: '24' });
  if (selectedCategory) {
    apiParams.set('category', selectedCategory);
  }
  if (selectedLevel) {
    apiParams.set('level', selectedLevel);
  }

  const payload = await apiPublicServerFetch<{ items: ShowcaseItem[] }>(
    `/api/labs/showcase?${apiParams.toString()}`,
    { revalidate: 120 }
  ).catch(() => null);

  const items = payload?.items ?? [];
  const hasFilters = Boolean(selectedCategory || selectedLevel);

  function buildFilterHref(next: { category?: string; level?: string }): string {
    const qs = new URLSearchParams();
    const cat = next.category ?? selectedCategory;
    const lvl = next.level ?? selectedLevel;
    if (cat) {
      qs.set('category', cat);
    }
    if (lvl) {
      qs.set('level', lvl);
    }
    const str = qs.toString();
    return str ? `/showcase?${str}` : '/showcase';
  }

  return (
    <div className="flex flex-col">
      <section className="border-b border-black/10 bg-[#f2efe9] dark:border-white/10 dark:bg-[#101113]">
        <div className="animate-hero-enter mx-auto flex max-w-7xl flex-col justify-between gap-5 px-4 py-10 sm:flex-row sm:items-end sm:px-6 sm:py-12">
          <div className="max-w-2xl space-y-2.5">
            <Badge variant="success">
              <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} />
              Creator-verified proof of work
            </Badge>
            <h1 className="font-display text-3xl font-normal tracking-[-0.025em] text-[#1a1917] sm:text-4xl dark:text-[#eceae4]">
              Student lab showcase
            </h1>
            <p className="text-sm leading-relaxed text-[#57534e] sm:text-base dark:text-[#a4a096]">
              Every project featured here passed human code review on a Tool School hands-on lab
              and was explicitly opted in by its builder.
            </p>
          </div>
          <Button size="md" asChild className="shrink-0">
            <Link href="/courses">
              Build your own lab
              <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
            </Link>
          </Button>
        </div>
      </section>

      <div className="mx-auto w-full max-w-7xl space-y-7 px-4 py-8 sm:px-6">
        <div className="-mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          <Link
            href={buildFilterHref({ category: '' })}
            className={`shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              !selectedCategory
                ? 'bg-[#1a1917] text-[#f8f6f1] dark:bg-[#eceae4] dark:text-[#151618]'
                : 'border border-black/10 bg-[#fdfcf9] text-[#57534e] hover:border-black/25 hover:text-[#1a1917] dark:border-white/10 dark:bg-[#1b1d20] dark:text-[#a4a096] dark:hover:border-white/25 dark:hover:text-[#eceae4]'
            }`}
          >
            All categories
          </Link>
          {COURSE_CATEGORIES.map((category) => (
            <Link
              key={category}
              href={buildFilterHref({ category })}
              className={`shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                selectedCategory === category
                  ? 'bg-[#1d4ed8] text-white dark:bg-[#60a5fa] dark:text-[#101113]'
                  : 'border border-black/10 bg-[#fdfcf9] text-[#57534e] hover:border-black/25 hover:text-[#1a1917] dark:border-white/10 dark:bg-[#1b1d20] dark:text-[#a4a096] dark:hover:border-white/25 dark:hover:text-[#eceae4]'
              }`}
            >
              {category}
            </Link>
          ))}

          <span className="mx-1 hidden h-4 w-px shrink-0 bg-black/10 sm:inline-block dark:bg-white/10" />

          {COURSE_LEVELS.map((level) => {
            const active = selectedLevel === level;
            return (
              <Link
                key={level}
                href={buildFilterHref({ level: active ? '' : level })}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#1a1917] text-[#f8f6f1] dark:bg-[#eceae4] dark:text-[#151618]'
                    : 'border border-black/10 bg-[#f2efe9] text-[#57534e] hover:text-[#1a1917] dark:border-white/10 dark:bg-[#101113] dark:text-[#a4a096] dark:hover:text-[#eceae4]'
                }`}
              >
                {formatCourseLevel(level)}
              </Link>
            );
          })}

          {hasFilters && (
            <Link
              href="/showcase"
              className="ml-1 shrink-0 text-xs font-medium text-[#1d4ed8] hover:underline dark:text-[#60a5fa]"
            >
              Reset filters
            </Link>
          )}
        </div>

        {items.length === 0 ? (
          <Card className="p-12 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-black/10 bg-[#f2efe9] text-[#57534e] dark:border-white/10 dark:bg-[#24262b] dark:text-[#a4a096]">
              <Award className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <p className="mt-4 text-base font-medium text-[#1a1917] dark:text-[#eceae4]">
              {hasFilters
                ? 'No showcased lab builds match these filters yet'
                : 'Be the first engineer featured in the showcase'}
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-[#57534e] dark:text-[#a4a096]">
              {hasFilters
                ? 'Try selecting another category or clearing the difficulty filter.'
                : 'Complete the free starter lab, opt in to the public gallery on submission, and pass creator review to display your verified project here.'}
            </p>
            <Button className="mt-5" asChild>
              <Link
                href={
                  hasFilters
                    ? '/showcase'
                    : '/courses/production-api-starter-kit-free-bootcamp'
                }
              >
                {hasFilters ? 'Show all builds' : 'Start free starter lab'}
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
              </Link>
            </Button>
          </Card>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {items.map((item, idx) => {
              const theme = getCategoryVisualTheme(item.courseCategory);
              return (
                <MotionReveal
                  key={item.id}
                  delayMs={Math.min(idx * 45, 240)}
                  className={`h-full ${idx >= 3 ? 'cv-auto-card' : ''}`}
                >
                  <div className="flex h-full flex-col justify-between overflow-hidden rounded-xl border border-black/10 bg-[#fdfcf9] transition-colors duration-150 hover:border-black/25 dark:border-white/10 dark:bg-[#1b1d20] dark:hover:border-white/25">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 bg-[#f2efe9]/60 px-5 py-3 dark:border-white/10 dark:bg-[#151618]">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534e] dark:text-[#a4a096]">
                          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${theme.dotColor}`} />
                          {item.courseCategory}
                        </span>
                        <Badge variant="neutral">{formatCourseLevel(item.courseLevel)}</Badge>
                      </div>

                      <CardHeader className="space-y-2.5">
                        <CardTitle className="text-base leading-snug">{item.labTitle}</CardTitle>
                        <div className="flex items-center gap-2 text-xs text-[#6f6a63] dark:text-[#848078]">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1a1917] font-mono text-[11px] font-medium text-[#f8f6f1] dark:bg-[#eceae4] dark:text-[#151618]">
                            {getInitials(item.builderName)}
                          </span>
                          <div className="truncate tabular-nums">
                            {item.builderUserId ? (
                              <Link
                                href={`/u/${item.builderUserId}`}
                                className="font-medium text-[#1a1917] hover:text-[#1d4ed8] hover:underline dark:text-[#eceae4] dark:hover:text-[#60a5fa]"
                              >
                                {item.builderName}
                              </Link>
                            ) : (
                              <span className="font-medium text-[#1a1917] dark:text-[#eceae4]">
                                {item.builderName}
                              </span>
                            )}
                            {item.reviewedAt ? ` · ${formatDate(item.reviewedAt)}` : ''}
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-3">
                        <p className="line-clamp-3 text-xs leading-relaxed text-[#57534e] dark:text-[#a4a096]">
                          {item.labSummary}
                        </p>
                        <Link
                          href={`/courses/${item.courseSlug}`}
                          className="inline-block text-xs font-medium text-[#1d4ed8] hover:underline dark:text-[#60a5fa]"
                        >
                          Playbook: {item.courseTitle}
                        </Link>
                      </CardContent>
                    </div>

                    <CardFooter className="flex flex-wrap gap-2 border-t border-black/10 bg-[#f2efe9]/50 px-5 py-3.5 dark:border-white/10 dark:bg-[#151618]/60">
                      <Button size="sm" variant="outline" asChild>
                        <a href={item.repoUrl} target="_blank" rel="noopener noreferrer">
                          <GitBranch className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Repository
                        </a>
                      </Button>
                      {item.liveUrl && (
                        <Button size="sm" variant="ghost" asChild>
                          <a href={item.liveUrl} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                            Live demo
                          </a>
                        </Button>
                      )}
                    </CardFooter>
                  </div>
                </MotionReveal>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
