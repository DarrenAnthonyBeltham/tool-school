import { Badge, Button, Card, CardContent, CardFooter, CardHeader, CardTitle } from '@tool-school/ui';
import { ArrowRight, BookOpen, Cpu, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { apiPublicServerFetch } from '@/lib/api-server';
import type { CatalogResponse } from '@/lib/api-types';
import { formatCourseLevel, formatIdr } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const catalog = await apiPublicServerFetch<CatalogResponse>('/api/courses?limit=3', {
    revalidate: 120,
    tags: ['courses']
  }).catch(() => null);

  const featuredCourses = catalog?.items ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
      <section className="max-w-3xl">
        <Badge variant="accent">Modern Editorial Learning SaaS</Badge>
        <h1 className="mt-4 text-4xl font-bold tracking-tight text-zinc-900 sm:text-5xl dark:text-zinc-50">
          Deep technical playbooks paired with a course-scoped AI Tutor.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-zinc-600 sm:text-lg dark:text-zinc-400">
          Study Modern Software Engineering, Developer Tools, Applied AI Engineering, and
          Backend System Design with distraction-free reading, cited RAG answers, and
          chapter-grounded quizzes.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Button size="lg" asChild>
            <Link href="/courses">
              Browse Catalog
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/pricing">Explore AI Plans</Link>
          </Button>
          <Button size="lg" variant="ghost" asChild>
            <Link href="/studio">Open Creator Studio</Link>
          </Button>
        </div>
      </section>

      <section className="mt-14 grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <BookOpen className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <CardTitle className="mt-2">Calm Long-Form Reading</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-zinc-600 dark:text-zinc-400">
            Structured Markdown chapters and attached PDF playbooks tuned to a 70-character
            measure with zero marketplace clutter.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Cpu className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <CardTitle className="mt-2">Strict Course-Scoped RAG</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-zinc-600 dark:text-zinc-400">
            Every AI answer is grounded exclusively in the enrolled course&apos;s pgvector
            chunks with clickable chapter citations.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <ShieldCheck className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <CardTitle className="mt-2">Creator-First Economics</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-zinc-600 dark:text-zinc-400">
            Transparent 90/10 creator revenue split, direct-to-storage PDF uploads, and
            real-time indexing telemetry.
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
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="neutral">{course.category}</Badge>
                  <Badge variant="accent">{formatCourseLevel(course.level)}</Badge>
                </div>
                <CardTitle className="mt-3 text-lg">
                  <Link href={`/courses/${course.slug}`} className="hover:text-indigo-600 dark:hover:text-indigo-400">
                    {course.title}
                  </Link>
                </CardTitle>
                <p className="mt-2 line-clamp-3 text-sm text-zinc-600 dark:text-zinc-400">
                  {course.summary}
                </p>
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