import {
  COURSE_CATEGORIES,
  COURSE_LEVELS,
  courseLevelSchema,
  type CourseLevel
} from '@tool-school/shared';
import { Badge, Button, Card, CardContent, CardFooter, CardHeader, CardTitle } from '@tool-school/ui';
import { ArrowRight, CheckCircle2, ExternalLink, GitBranch, Sparkles } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AmbientAurora, MotionReveal, SpotlightCard } from '@/components/motion-primitives';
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
      <section className="relative overflow-hidden border-b border-zinc-200/80 bg-hero-atmosphere dark:border-zinc-800/80">
        <AmbientAurora variant="compact" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-grid-subtle [mask-image:linear-gradient(to_bottom,white,transparent_95%)]"
        />
        <div className="animate-hero-enter relative mx-auto flex max-w-7xl flex-col justify-between gap-5 px-4 py-10 sm:flex-row sm:items-end sm:px-6 sm:py-12">
          <div className="max-w-2xl space-y-2.5">
            <Badge variant="success">
              <CheckCircle2 className="h-3 w-3" />
              Creator-Verified Proof of Work
            </Badge>
            <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl dark:text-zinc-50">
              Student Lab Showcase
            </h1>
            <p className="text-sm leading-relaxed text-zinc-600 sm:text-base dark:text-zinc-400">
              Every project featured here passed human code review on a Tool School hands-on lab
              and was explicitly opted in by its builder.
            </p>
          </div>
          <Button size="md" asChild className="shrink-0">
            <Link href="/courses">
              Build Your Own Lab
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </section>

      <div className="mx-auto w-full max-w-7xl space-y-7 px-4 py-8 sm:px-6">
        <div className="-mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          <Link
            href={buildFilterHref({ category: '' })}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${
              !selectedCategory
                ? 'bg-zinc-900 text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-950'
                : 'border border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300'
            }`}
          >
            All Categories
          </Link>
          {COURSE_CATEGORIES.map((category) => (
            <Link
              key={category}
              href={buildFilterHref({ category })}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${
                selectedCategory === category
                  ? 'bg-indigo-600 text-white shadow-xs shadow-indigo-600/20 dark:bg-indigo-500'
                  : 'border border-zinc-200 bg-white text-zinc-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-indigo-500/40'
              }`}
            >
              {category}
            </Link>
          ))}

          <span className="mx-1 hidden h-4 w-px shrink-0 bg-zinc-200 sm:inline-block dark:bg-zinc-800" />

          {COURSE_LEVELS.map((level) => {
            const active = selectedLevel === level;
            return (
              <Link
                key={level}
                href={buildFilterHref({ level: active ? '' : level })}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-all ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'border border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
                }`}
              >
                {formatCourseLevel(level)}
              </Link>
            );
          })}

          {hasFilters && (
            <Link
              href="/showcase"
              className="ml-1 shrink-0 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Reset filters
            </Link>
          )}
        </div>

        {items.length === 0 ? (
          <Card className="p-12 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <p className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {hasFilters
                ? 'No showcased lab builds match these filters yet'
                : 'Be the first engineer featured in the showcase'}
            </p>
            <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
              {hasFilters
                ? 'Try selecting another category or clearing the difficulty filter.'
                : 'Complete the free starter lab, opt in to the public gallery on submission, and pass creator review to display your shipped project here.'}
            </p>
            <Button className="mt-5" asChild>
              <Link
                href={
                  hasFilters
                    ? '/showcase'
                    : '/courses/production-api-starter-kit-free-bootcamp'
                }
              >
                {hasFilters ? 'Show All Builds' : 'Start Free Starter Lab'}
                <ArrowRight className="h-4 w-4" />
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
                  delayMs={Math.min(idx * 65, 360)}
                  className={`h-full ${idx >= 3 ? 'cv-auto-card' : ''}`}
                >
                  <SpotlightCard className="h-full overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-2xs transition-all duration-300 hover:-translate-y-1 hover:border-indigo-300/70 hover:shadow-lg dark:border-zinc-800/90 dark:bg-zinc-900/85 dark:hover:border-indigo-500/40">
                    <div className="flex h-full flex-col justify-between">
                      <div>
                        <div
                          className={`flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 bg-gradient-to-br px-5 py-3 dark:border-zinc-800/80 ${theme.bannerGradient}`}
                        >
                          <span className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                            {item.courseCategory}
                          </span>
                          <Badge variant="neutral">{formatCourseLevel(item.courseLevel)}</Badge>
                        </div>

                        <CardHeader className="space-y-2.5">
                          <CardTitle className="text-base leading-snug">{item.labTitle}</CardTitle>
                          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600/15 font-mono text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                              {getInitials(item.builderName)}
                            </span>
                            <div className="truncate">
                              {item.builderUserId ? (
                                <Link
                                  href={`/u/${item.builderUserId}`}
                                  className="font-semibold text-zinc-900 hover:text-indigo-600 hover:underline dark:text-zinc-100 dark:hover:text-indigo-400"
                                >
                                  {item.builderName}
                                </Link>
                              ) : (
                                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                  {item.builderName}
                                </span>
                              )}
                              {item.reviewedAt ? ` · ${formatDate(item.reviewedAt)}` : ''}
                            </div>
                          </div>
                        </CardHeader>

                        <CardContent className="space-y-3">
                          <p className="line-clamp-3 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                            {item.labSummary}
                          </p>
                          <Link
                            href={`/courses/${item.courseSlug}`}
                            className="inline-block text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            Playbook: {item.courseTitle}
                          </Link>
                        </CardContent>
                      </div>

                      <CardFooter className="flex flex-wrap gap-2 border-t border-zinc-100 bg-zinc-50/50 px-5 py-3.5 dark:border-zinc-800/80 dark:bg-zinc-950/40">
                        <Button size="sm" variant="outline" asChild>
                          <a href={item.repoUrl} target="_blank" rel="noopener noreferrer">
                            <GitBranch className="h-3.5 w-3.5" />
                            Repository
                          </a>
                        </Button>
                        {item.liveUrl && (
                          <Button size="sm" variant="ghost" asChild>
                            <a href={item.liveUrl} target="_blank" rel="noopener noreferrer">
                              <ExternalLink className="h-3.5 w-3.5" />
                              Live Demo
                            </a>
                          </Button>
                        )}
                      </CardFooter>
                    </div>
                  </SpotlightCard>
                </MotionReveal>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
