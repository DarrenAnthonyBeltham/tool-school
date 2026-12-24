import { COURSE_CATEGORIES, formatCourseCategoriesList } from '@tool-school/shared';
import { Badge, Button } from '@tool-school/ui';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Compass,
  Cpu,
  Layers,
  ShieldCheck,
  Sparkles,
  Terminal
} from 'lucide-react';
import Link from 'next/link';
import { CourseCard } from '@/components/course-card';
import { HeroWorkspaceShowcase } from '@/components/hero-workspace-showcase';
import {
  AmbientAurora,
  KineticMarquee,
  MotionReveal,
  SpotlightCard
} from '@/components/motion-primitives';
import { ProofOfSkillMotionSection } from '@/components/proof-of-skill-motion';
import { apiPublicServerFetch } from '@/lib/api-server';
import type { CatalogResponse } from '@/lib/api-types';
import { getCategoryVisualTheme } from '@/lib/course-visuals';

export const dynamic = 'force-dynamic';

function TrackIcon({ iconKey }: { iconKey: 'ai' | 'systems' | 'tools' | 'interview' }) {
  if (iconKey === 'ai') {
    return <Cpu className="h-4 w-4" />;
  }
  if (iconKey === 'tools') {
    return <Terminal className="h-4 w-4" />;
  }
  if (iconKey === 'interview') {
    return <Compass className="h-4 w-4" />;
  }
  return <Layers className="h-4 w-4" />;
}

function mapCategoryTint(iconKey: 'ai' | 'systems' | 'tools' | 'interview') {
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
      ? `Start Free ${freeLeadMagnet.totalLabMinutes}-Min Lab`
      : 'Start Free Starter Lab';

  return (
    <div className="flex flex-col">
      {/* Kinetic Atmospheric Hero */}
      <section className="relative overflow-hidden border-b border-zinc-200/80 bg-hero-atmosphere dark:border-zinc-800/80">
        <AmbientAurora variant="hero" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-grid-subtle [mask-image:linear-gradient(to_bottom,white,transparent_90%)]"
        />

        <div className="relative mx-auto max-w-7xl px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-14 lg:pb-24 lg:pt-20">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="min-w-0 space-y-5 sm:space-y-6 lg:col-span-6">
              <div
                style={{ animationDelay: '0ms' }}
                className="animate-hero-enter inline-flex items-center gap-2 rounded-full border border-indigo-200/80 bg-white/85 px-3 py-1 text-xs font-medium text-indigo-700 shadow-2xs backdrop-blur-sm dark:border-indigo-500/30 dark:bg-zinc-900/85 dark:text-indigo-300"
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-pulse-halo absolute inline-flex h-full w-full rounded-full bg-emerald-500" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                Project-Based Engineering Playbooks
              </div>

              <h1
                style={{ animationDelay: '80ms' }}
                className="animate-hero-enter text-3xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl lg:text-[3.25rem] lg:leading-[1.06] dark:text-zinc-50"
              >
                Ship real systems,{' '}
                <span className="animate-gradient-text bg-gradient-to-r from-indigo-600 via-violet-500 to-emerald-500 bg-clip-text text-transparent dark:from-indigo-400 dark:via-violet-400 dark:to-emerald-400">
                  prove your skill
                </span>
                , and learn with cited AI.
              </h1>

              <p
                style={{ animationDelay: '160ms' }}
                className="animate-hero-enter max-w-xl text-sm leading-relaxed text-zinc-600 sm:text-base lg:text-lg dark:text-zinc-400"
              >
                Master {formatCourseCategoriesList()} through runnable engineering labs,
                human creator code reviews, verifiable PDF credentials, and course-scoped RAG
                tutoring.
              </p>

              <div
                style={{ animationDelay: '240ms' }}
                className="animate-hero-enter flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3"
              >
                {freeLeadMagnet ? (
                  <Button
                    size="lg"
                    asChild
                    className="shimmer-overlay relative w-full overflow-hidden sm:w-auto"
                  >
                    <Link href={`/courses/${freeLeadMagnet.slug}`}>
                      {freeLabDurationLabel}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                ) : (
                  <Button
                    size="lg"
                    asChild
                    className="shimmer-overlay relative w-full overflow-hidden sm:w-auto"
                  >
                    <Link href="/courses">
                      Browse Catalog
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                )}
                <Button size="lg" variant="outline" asChild className="w-full sm:w-auto">
                  <Link href="/courses">Browse All Playbooks</Link>
                </Button>
                <Button size="lg" variant="ghost" asChild className="w-full sm:w-auto">
                  <Link href="/pricing">Explore AI Plans</Link>
                </Button>
              </div>

              <div
                style={{ animationDelay: '320ms' }}
                className="animate-hero-enter flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-zinc-500 dark:text-zinc-400"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  Course-scoped pgvector RAG
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  48h human lab review SLA
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Award className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  Verifiable PDF certificates
                </span>
              </div>
            </div>

            <div
              style={{ animationDelay: '180ms' }}
              className="animate-hero-enter min-w-0 lg:col-span-6"
            >
              <HeroWorkspaceShowcase />
            </div>
          </div>
        </div>
      </section>

      {/* Infinite Engineering Capabilities Marquee */}
      <KineticMarquee />

      <div className="mx-auto w-full max-w-7xl space-y-16 px-4 py-12 sm:space-y-22 sm:px-6 sm:py-16">
        {/* Free Lead-Magnet Spotlight */}
        {freeLeadMagnet && (
          <MotionReveal>
            <section>
              <div className="shimmer-overlay relative overflow-hidden rounded-3xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50 via-white to-teal-50/70 p-6 shadow-md shadow-emerald-950/5 sm:p-8 dark:border-emerald-500/30 dark:from-emerald-950/45 dark:via-zinc-900 dark:to-teal-950/25">
                <AmbientAurora variant="emerald" />
                <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                  <div className="max-w-2xl space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="success">
                        <Sparkles className="h-3 w-3" />
                        Free Starter Bootcamp · Rp 0
                      </Badge>
                      <Badge variant="neutral">{freeLeadMagnet.category}</Badge>
                      {(freeLeadMagnet.labCount ?? 0) > 0 && (
                        <span className="font-mono text-xs font-medium text-emerald-800 dark:text-emerald-300">
                          {freeLeadMagnet.labCount} hands-on lab + PDF certificate
                        </span>
                      )}
                    </div>
                    <h2 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                      {freeLeadMagnet.title}
                    </h2>
                    <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                      {freeLeadMagnet.summary}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col gap-2 lg:items-end">
                    <Button
                      size="lg"
                      asChild
                      className="w-full bg-emerald-600 hover:bg-emerald-700 sm:w-auto dark:bg-emerald-500 dark:hover:bg-emerald-400"
                    >
                      <Link href={`/courses/${freeLeadMagnet.slug}`}>
                        Enroll Free Now
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </Button>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      No credit card required · Lifetime access
                    </span>
                  </div>
                </div>
              </div>
            </section>
          </MotionReveal>
        )}

        {/* Animated 3-Step Proof-of-Skill Loop */}
        <section className="cv-auto-section space-y-7">
          <MotionReveal>
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                The Proof-of-Skill Loop
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl dark:text-zinc-50">
                Built for engineers who learn by shipping, not passively watching videos.
              </h2>
            </div>
          </MotionReveal>

          <ProofOfSkillMotionSection />
        </section>

        {/* Featured Playbooks */}
        <section className="cv-auto-section space-y-6">
          <MotionReveal>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Curated Curriculum
                </p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl dark:text-zinc-50">
                  Featured Engineering Playbooks
                </h2>
                <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                  Published directly by practitioners with verifiable labs and cited AI tutoring.
                </p>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link href="/courses">
                  View all courses
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </MotionReveal>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {featuredCourses.map((course, idx) => (
              <MotionReveal key={course.id} delayMs={idx * 90} className="h-full">
                <CourseCard course={course} />
              </MotionReveal>
            ))}
          </div>
        </section>

        {/* Browse by Engineering Track */}
        <section className="cv-auto-section space-y-6">
          <MotionReveal>
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Engineering Tracks
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                Explore by Specialization
              </h2>
            </div>
          </MotionReveal>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {COURSE_CATEGORIES.map((category, idx) => {
              const theme = getCategoryVisualTheme(category);
              return (
                <MotionReveal key={category} delayMs={idx * 80} className="h-full">
                  <SpotlightCard
                    tint={mapCategoryTint(theme.iconKey)}
                    className={`group h-full overflow-hidden rounded-2xl border border-zinc-200/90 bg-gradient-to-br transition-all duration-300 hover:-translate-y-1 hover:border-indigo-400/60 hover:shadow-lg dark:border-zinc-800/90 dark:hover:border-indigo-500/40 ${theme.bannerGradient}`}
                  >
                    <Link
                      href={`/courses?category=${encodeURIComponent(category)}`}
                      className="flex h-full flex-col justify-between p-5"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span
                            className={`flex h-9 w-9 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3 ${theme.accentBg} ${theme.accentText}`}
                          >
                            <TrackIcon iconKey={theme.iconKey} />
                          </span>
                          <ArrowUpRight className="h-4 w-4 text-zinc-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-indigo-600 dark:group-hover:text-indigo-400" />
                        </div>
                        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                          {category}
                        </h3>
                        <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                          {theme.tagline}
                        </p>
                      </div>
                    </Link>
                  </SpotlightCard>
                </MotionReveal>
              );
            })}
          </div>
        </section>

        {/* Closing Dual CTA */}
        <MotionReveal className="cv-auto-section">
          <section className="shimmer-overlay relative overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-950 p-6 text-zinc-50 shadow-2xl shadow-indigo-950/20 sm:p-8 lg:p-10">
            <AmbientAurora variant="hero" />
            <div className="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center lg:gap-8">
              <div className="max-w-2xl space-y-2.5">
                <Badge
                  variant="accent"
                  className="border-indigo-500/40 bg-indigo-500/15 text-indigo-300"
                >
                  Learners &amp; Independent Creators
                </Badge>
                <h2 className="text-xl font-bold tracking-tight sm:text-2xl lg:text-3xl">
                  Ready to build verifiable proof of skill—or publish your own playbook?
                </h2>
                <p className="text-sm leading-relaxed text-zinc-400">
                  Start with a free hands-on lab today, or open Creator Studio to author Markdown
                  courses with automatic RAG indexing and keep 90% net creator revenue.
                </p>
              </div>
              <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                <Button size="lg" asChild className="w-full sm:w-auto">
                  <Link href="/courses">
                    Explore Playbooks
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  asChild
                  className="w-full border-zinc-700 bg-zinc-900 text-zinc-100 hover:border-zinc-600 hover:bg-zinc-800 sm:w-auto"
                >
                  <Link href="/studio">Open Creator Studio</Link>
                </Button>
              </div>
            </div>
          </section>
        </MotionReveal>
      </div>
    </div>
  );
}
