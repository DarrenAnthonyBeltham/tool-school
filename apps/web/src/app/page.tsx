import { formatCourseCategoriesList } from '@tool-school/shared';
import { Badge, Button, Card, CardContent, CardFooter, CardHeader, CardTitle } from '@tool-school/ui';
import { ArrowRight, Award, BookOpen, Sparkles, Star, Wrench } from 'lucide-react';
import Link from 'next/link';
import { apiPublicServerFetch } from '@/lib/api-server';
import type { CatalogResponse } from '@/lib/api-types';
import { formatCourseLevel, formatIdr } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [catalog, freeCatalog] = await Promise.all([
    apiPublicServerFetch<CatalogResponse>('/api/courses?limit=6', {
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
  const featuredCourses = allItems.filter((item) => item.id !== freeLeadMagnet?.id).slice(0, 3);
  const freeLabDurationLabel =
    freeLeadMagnet && (freeLeadMagnet.totalLabMinutes ?? 0) > 0
      ? `Start Free ${freeLeadMagnet.totalLabMinutes}-Min Lab`
      : 'Start Free Starter Lab';

  return (
    <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
      <section className="max-w-3xl">
        <Badge variant="accent">Project-Based Engineering Playbooks</Badge>
        <h1 className="mt-4 text-4xl font-bold tracking-tight text-zinc-900 sm:text-5xl dark:text-zinc-50">
          Ship real systems, verify your skills, and learn with course-scoped AI.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-zinc-600 sm:text-lg dark:text-zinc-400">
          Study {formatCourseCategoriesList()} through hands-on engineering labs, verified
          learner outcomes, shareable completion certificates, and cited RAG tutoring.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          {freeLeadMagnet ? (
            <Button size="lg" asChild>
              <Link href={`/courses/${freeLeadMagnet.slug}`}>
                {freeLabDurationLabel}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          ) : (
            <Button size="lg" asChild>
              <Link href="/courses">
                Browse Catalog
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          )}
          <Button size="lg" variant="outline" asChild>
            <Link href="/courses">Browse All Playbooks</Link>
          </Button>
          <Button size="lg" variant="ghost" asChild>
            <Link href="/pricing">Explore AI Plans</Link>
          </Button>
        </div>
      </section>

      {freeLeadMagnet && (
        <section className="mt-10">
          <div className="flex flex-col justify-between gap-6 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-6 sm:flex-row sm:items-center dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <div className="max-w-2xl space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success">
                  <Sparkles className="h-3 w-3" />
                  Free Lead-Magnet Bootcamp · Rp 0
                </Badge>
                <Badge variant="neutral">{freeLeadMagnet.category}</Badge>
                {(freeLeadMagnet.labCount ?? 0) > 0 && (
                  <span className="font-mono text-xs text-emerald-800 dark:text-emerald-300">
                    {freeLeadMagnet.labCount} hands-on lab + PDF certificate
                  </span>
                )}
              </div>
              <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                {freeLeadMagnet.title}
              </h2>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                {freeLeadMagnet.summary}
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-2 sm:items-end">
              <Button size="lg" asChild>
                <Link href={`/courses/${freeLeadMagnet.slug}`}>
                  Enroll Free Now
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                No credit card required · Instant access
              </span>
            </div>
          </div>
        </section>
      )}

      <section className="mt-14 grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <Wrench className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <CardTitle className="mt-2">Real Projects &amp; Deliverable Labs</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-zinc-600 dark:text-zinc-400">
            Every playbook includes concrete engineering labs with deliverable checklists,
            repository submissions, and architecture trade-off memos.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Award className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <CardTitle className="mt-2">Verifiable Proof of Skill</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-zinc-600 dark:text-zinc-400">
            Finish all chapters and pass creator-reviewed hands-on labs to earn verifiable
            Tool School certificates with official PDFs and LinkedIn export.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <BookOpen className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <CardTitle className="mt-2">Verified Reviews &amp; Lifecycle Alerts</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-zinc-600 dark:text-zinc-400">
            Enrollment-verified learner reviews, transparent creator revenue sharing, and
            Email + WhatsApp milestone alerts that keep momentum high.
          </CardContent>
        </Card>
      </section>

      <section className="mt-16">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              Featured Playbooks
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Published directly by independent systems and AI engineers.
            </p>
          </div>
          <Link
            href="/courses"
            className="text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            View all courses
          </Link>
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {featuredCourses.map((course) => (
            <Card key={course.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="neutral">{course.category}</Badge>
                  <Badge variant="accent">{formatCourseLevel(course.level)}</Badge>
                </div>
                <CardTitle className="mt-3 text-lg">
                  <Link
                    href={`/courses/${course.slug}`}
                    className="hover:text-indigo-600 dark:hover:text-indigo-400"
                  >
                    {course.title}
                  </Link>
                </CardTitle>
                <p className="mt-2 line-clamp-3 text-sm text-zinc-600 dark:text-zinc-400">
                  {course.summary}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                  {(course.labCount ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                      <Wrench className="h-3.5 w-3.5" />
                      {course.labCount} {course.labCount === 1 ? 'lab' : 'labs'}
                    </span>
                  )}
                  {(course.reviewCount ?? 0) > 0 && course.averageRating != null && (
                    <span className="inline-flex items-center gap-1 font-medium text-zinc-700 dark:text-zinc-300">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                      {course.averageRating.toFixed(1)} ({course.reviewCount})
                    </span>
                  )}
                </div>
              </CardHeader>
              <CardFooter className="border-t border-zinc-100 pt-4 dark:border-zinc-800">
                <div className="flex flex-col">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    {course.creatorName}
                  </span>
                  <span className="font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {formatIdr(course.priceIdr)}
                  </span>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/courses/${course.slug}`}>Inspect syllabus</Link>
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
