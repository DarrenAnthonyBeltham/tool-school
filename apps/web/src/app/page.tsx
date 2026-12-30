import { COURSE_CATEGORIES, formatCourseCategoriesList } from '@tool-school/shared';
import { Badge, Button } from '@tool-school/ui';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { CourseCard } from '@/components/course-card';
import { HeroWorkspaceShowcase } from '@/components/hero-workspace-showcase';
import { MotionReveal } from '@/components/motion-primitives';
import { ProofOfSkillMotionSection } from '@/components/proof-of-skill-motion';
import { TrackSchematicMark } from '@/components/track-icons';
import { apiPublicServerFetch } from '@/lib/api-server';
import type { CatalogResponse } from '@/lib/api-types';
import { getCategoryVisualTheme } from '@/lib/course-visuals';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [catalog, freeCatalog] = await Promise.all([
    apiPublicServerFetch<CatalogResponse>('/api/courses?limit=6&sort=popular', {
      revalidate: 120,
      tags: ['courses']
    }).catch(() => null),
    apiPublicServerFetch<CatalogResponse>('/api/courses?freeOnly=true&limit=1', {
      revalidate: 120,
      tags: ['courses']
    }).catch(() => null)
  ]);

  const allItems = catalog?.items ?? [];
  const freeLeadMagnet =
    freeCatalog?.items?.[0] ?? allItems.find((item) => item.priceIdr <= 0) ?? null;
  const featuredCourses = allItems
    .filter((item) => item.id !== freeLeadMagnet?.id)
    .slice(0, 3);
  const freeLabDurationLabel =
    freeLeadMagnet && (freeLeadMagnet.totalLabMinutes ?? 0) > 0
      ? `Start free ${freeLeadMagnet.totalLabMinutes}-min lab`
      : 'Start free starter lab';

  return (
    <div className="flex flex-col">
      {/* Editorial Split Hero */}
      <section className="border-b border-black/10 bg-[#f8f6f1] dark:border-white/10 dark:bg-[#151618]">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:py-24">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="animate-hero-enter min-w-0 space-y-6 lg:col-span-5">
              <h1 className="font-display text-4xl font-normal leading-[1.06] tracking-[-0.025em] text-[#1a1917] sm:text-5xl lg:text-[3.35rem] dark:text-[#eceae4]">
                Engineering playbooks with cited AI and reviewed code labs
              </h1>

              <p className="max-w-[36rem] text-base leading-relaxed text-[#57534e] sm:text-lg dark:text-[#a4a096]">
                Build across {formatCourseCategoriesList()} with chapter-grounded tutoring,
                human code review within 48 hours, and verifiable PDF credentials.
              </p>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
                {freeLeadMagnet ? (
                  <Button size="lg" asChild className="w-full sm:w-auto">
                    <Link href={`/courses/${freeLeadMagnet.slug}`}>
                      {freeLabDurationLabel}
                      <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                    </Link>
                  </Button>
                ) : (
                  <Button size="lg" asChild className="w-full sm:w-auto">
                    <Link href="/courses">
                      Browse playbooks
                      <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                    </Link>
                  </Button>
                )}
                <Button size="lg" variant="outline" asChild className="w-full sm:w-auto">
                  <Link href="/courses">Browse catalog</Link>
                </Button>
              </div>
            </div>

            <div className="animate-hero-enter min-w-0 lg:col-span-7">
              <HeroWorkspaceShowcase />
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-7xl space-y-20 px-4 py-16 sm:px-6 lg:py-20">
        {/* Free Starter Lab Spotlight */}
        {freeLeadMagnet && (
          <MotionReveal>
            <section>
              <div className="rounded-xl border border-black/10 border-l-2 border-l-[#1d4ed8] bg-[#fdfcf9] p-6 shadow-[0_1px_2px_rgba(26,25,23,0.05)] sm:p-8 dark:border-white/10 dark:border-l-[#60a5fa] dark:bg-[#1b1d20] dark:shadow-none">
                <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                  <div className="max-w-2xl space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="success">Free starter lab</Badge>
                      <Badge variant="neutral">{freeLeadMagnet.category}</Badge>
                      {(freeLeadMagnet.labCount ?? 0) > 0 && (
                        <span className="font-mono text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                          {freeLeadMagnet.labCount} reviewed lab · PDF credential
                        </span>
                      )}
                    </div>
                    <h2 className="font-display text-2xl font-normal tracking-[-0.02em] text-[#1a1917] sm:text-3xl dark:text-[#eceae4]">
                      {freeLeadMagnet.title}
                    </h2>
                    <p className="text-sm leading-relaxed text-[#57534e] dark:text-[#a4a096]">
                      {freeLeadMagnet.summary}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col gap-2 lg:items-end">
                    <Button size="lg" asChild className="w-full sm:w-auto">
                      <Link href={`/courses/${freeLeadMagnet.slug}`}>
                        Enroll free
                        <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                      </Link>
                    </Button>
                    <span className="text-xs text-[#6f6a63] dark:text-[#848078]">
                      No credit card required · Lifetime access
                    </span>
                  </div>
                </div>
              </div>
            </section>
          </MotionReveal>
        )}

        {/* How Tool School Works */}
        <section className="cv-auto-section space-y-8">
          <MotionReveal>
            <div className="max-w-2xl space-y-2">
              <p className="font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
                Proof-of-skill loop
              </p>
              <h2 className="font-display text-3xl font-normal tracking-[-0.02em] text-[#1a1917] sm:text-4xl dark:text-[#eceae4]">
                Built for engineers who learn by building and code review
              </h2>
            </div>
          </MotionReveal>

          <ProofOfSkillMotionSection />
        </section>

        {/* Featured Playbooks */}
        <section className="cv-auto-section space-y-6">
          <MotionReveal>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1.5">
                <p className="font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
                  Curated curriculum
                </p>
                <h2 className="font-display text-3xl font-normal tracking-[-0.02em] text-[#1a1917] dark:text-[#eceae4]">
                  Featured engineering playbooks
                </h2>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/courses">
                  View all playbooks
                  <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                </Link>
              </Button>
            </div>
          </MotionReveal>

          <div className="grid gap-5 md:grid-cols-3">
            {featuredCourses.map((course, idx) => (
              <MotionReveal key={course.id} delayMs={idx * 50} className="h-full">
                <CourseCard course={course} />
              </MotionReveal>
            ))}
          </div>
        </section>

        {/* Engineering Tracks */}
        <section className="cv-auto-section space-y-6">
          <MotionReveal>
            <div className="space-y-1.5">
              <p className="font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
                Specializations
              </p>
              <h2 className="font-display text-3xl font-normal tracking-[-0.02em] text-[#1a1917] dark:text-[#eceae4]">
                Explore by engineering track
              </h2>
            </div>
          </MotionReveal>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {COURSE_CATEGORIES.map((category, idx) => {
              const theme = getCategoryVisualTheme(category);
              return (
                <MotionReveal key={category} delayMs={idx * 45} className="h-full">
                  <Link
                    href={`/courses?category=${encodeURIComponent(category)}`}
                    className="group flex h-full flex-col justify-between gap-4 rounded-xl border border-black/10 bg-[#fdfcf9] p-5 shadow-[0_1px_2px_rgba(26,25,23,0.05)] transition-[border-color,background-color] duration-150 hover:border-black/22 dark:border-white/10 dark:bg-[#1b1d20] dark:shadow-none dark:hover:border-white/22"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <TrackSchematicMark iconKey={theme.iconKey} />
                        <ArrowUpRight
                          className="h-4 w-4 text-[#6f6a63] transition-[color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#1d4ed8] dark:text-[#848078] dark:group-hover:text-[#93c5fd]"
                          strokeWidth={1.5}
                        />
                      </div>
                      <h3 className="text-sm font-medium text-[#1a1917] transition-colors group-hover:text-[#1d4ed8] dark:text-[#eceae4] dark:group-hover:text-[#93c5fd]">
                        {category}
                      </h3>
                      <p className="text-xs leading-relaxed text-[#57534e] dark:text-[#a4a096]">
                        {theme.tagline}
                      </p>
                    </div>
                  </Link>
                </MotionReveal>
              );
            })}
          </div>
        </section>

        {/* Closing Editorial CTA */}
        <MotionReveal>
          <section className="rounded-2xl border border-black/12 bg-[#1a1917] px-6 py-10 text-[#eceae4] sm:px-10 sm:py-12 dark:border-white/12 dark:bg-[#1b1d20]">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
              <div className="max-w-xl space-y-2">
                <p className="font-mono text-xs text-[#a4a096]">
                  For learners and authors
                </p>
                <h2 className="font-display text-2xl font-normal tracking-[-0.02em] text-[#eceae4] sm:text-3xl">
                  Start with the free starter lab or publish your own playbook
                </h2>
                <p className="text-sm leading-relaxed text-[#a4a096]">
                  Authors keep 90% net revenue on every course sale while Tool School handles
                  AI indexing, checkout, and credential verification.
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button
                  size="lg"
                  asChild
                  className="bg-[#eceae4] text-[#151618] hover:bg-white"
                >
                  <Link href="/courses">
                    Explore playbooks
                    <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                  </Link>
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  asChild
                  className="border-white/15 bg-transparent text-[#eceae4] hover:border-white/30 hover:bg-white/5"
                >
                  <Link href="/studio">Open creator studio</Link>
                </Button>
              </div>
            </div>
          </section>
        </MotionReveal>
      </div>
    </div>
  );
}
