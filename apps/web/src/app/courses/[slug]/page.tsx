import { Badge, Card, CardContent, CardHeader, CardTitle } from '@tool-school/ui';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  Lock,
  Sparkles,
  Star,
  Users,
  Wrench
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { CourseAccessCta } from '@/components/course-access-cta';
import { LazyCourseReviews } from '@/components/lazy-course-reviews';
import { AmbientAurora, MotionReveal } from '@/components/motion-primitives';
import { apiPublicServerFetch } from '@/lib/api-server';
import type { CourseDetailResponse } from '@/lib/api-types';
import { getCategoryVisualTheme, getInitials } from '@/lib/course-visuals';
import { formatCourseLevel, formatIdr } from '@/lib/format';

function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const getCourseDetailCached = cache(async (slug: string) =>
  apiPublicServerFetch<CourseDetailResponse>(`/api/courses/${slug}`, {
    revalidate: 300,
    tags: ['courses', `course:${slug}`]
  })
);

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await getCourseDetailCached(slug);

  if (!data) {
    return { title: 'Course Not Found' };
  }

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  const canonicalUrl = `${appUrl}/courses/${data.course.slug}`;

  return {
    title: data.course.title,
    description: data.course.summary,
    alternates: {
      canonical: canonicalUrl
    },
    openGraph: {
      type: 'website',
      title: data.course.title,
      description: data.course.summary,
      url: canonicalUrl,
      siteName: 'Tool School'
    }
  };
}

export default async function CourseDetailPage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await getCourseDetailCached(slug);

  if (!data) {
    notFound();
  }

  const { course, syllabus } = data;
  const labs = data.labs ?? [];
  const reviewSummary = data.reviewSummary ?? { averageRating: null, reviewCount: 0 };
  const enrolledCount = data.enrolledCount ?? 0;
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  const hasFreePreview = syllabus.some((chapter) => chapter.isFreePreview);
  const totalLabMinutes = labs.reduce((sum, item) => sum + item.estimatedMinutes, 0);
  const theme = getCategoryVisualTheme(course.category);

  const courseJsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: course.title,
    description: course.summary,
    url: `${appUrl}/courses/${course.slug}`,
    educationalLevel: formatCourseLevel(course.level),
    provider: {
      '@type': 'Organization',
      name: 'Tool School',
      sameAs: appUrl
    },
    offers: {
      '@type': 'Offer',
      price: course.priceIdr,
      priceCurrency: 'IDR',
      availability: 'https://schema.org/InStock'
    }
  };

  if (reviewSummary.reviewCount > 0 && reviewSummary.averageRating !== null) {
    courseJsonLd.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: reviewSummary.averageRating,
      reviewCount: reviewSummary.reviewCount
    };
  }

  return (
    <div className="flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(courseJsonLd) }}
      />

      {/* Atmospheric Course Hero Band */}
      <section
        className={`relative overflow-hidden border-b border-zinc-200/80 bg-gradient-to-br dark:border-zinc-800/80 ${theme.bannerGradient}`}
      >
        <AmbientAurora variant="compact" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-grid-subtle [mask-image:linear-gradient(to_bottom,white,transparent_95%)]"
        />
        <div className="animate-hero-enter relative mx-auto max-w-6xl px-4 pb-10 pt-8 sm:px-6">
          <nav
            aria-label="Breadcrumb"
            className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400"
          >
            <Link href="/courses" className="hover:text-zinc-900 dark:hover:text-zinc-100">
              Courses
            </Link>
            <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
            <Link
              href={`/courses?category=${encodeURIComponent(course.category)}`}
              className="hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              {course.category}
            </Link>
          </nav>

          <div className="max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="neutral">{course.category}</Badge>
              <Badge variant="accent">{formatCourseLevel(course.level)}</Badge>
              {course.priceIdr <= 0 && (
                <Badge variant="success">
                  <Sparkles className="h-3 w-3" />
                  Free Starter Playbook
                </Badge>
              )}
            </div>

            <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl lg:text-4xl dark:text-zinc-50">
              {course.title}
            </h1>

            <p className="text-base leading-relaxed text-zinc-600 dark:text-zinc-300">
              {course.summary}
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-sm text-zinc-600 dark:text-zinc-400">
              <Link
                href={`/u/${course.creatorId}`}
                className="inline-flex items-center gap-2 rounded-full border border-zinc-200/80 bg-white/80 py-1 pl-1 pr-3 text-xs font-medium text-zinc-900 shadow-2xs transition-colors hover:border-indigo-300 hover:text-indigo-700 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-100 dark:hover:border-indigo-500/40 dark:hover:text-indigo-300"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 font-mono text-[10px] font-semibold text-white">
                  {getInitials(course.creatorName)}
                </span>
                <span>{course.creatorName}</span>
              </Link>

              {reviewSummary.reviewCount > 0 && reviewSummary.averageRating !== null && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                  {reviewSummary.averageRating.toFixed(1)}{' '}
                  <span className="font-normal text-zinc-500">
                    ({reviewSummary.reviewCount}{' '}
                    {reviewSummary.reviewCount === 1 ? 'review' : 'reviews'})
                  </span>
                </span>
              )}

              {enrolledCount > 0 && (
                <span className="inline-flex items-center gap-1.5 text-xs">
                  <Users className="h-3.5 w-3.5 text-zinc-400" />
                  {enrolledCount} enrolled {enrolledCount === 1 ? 'engineer' : 'engineers'}
                </span>
              )}
            </div>
          </div>

          {/* Quick Facts Strip */}
          <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-zinc-200/80 bg-white/80 px-4 py-3 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-900/70">
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">Chapters</p>
              <p className="mt-0.5 text-lg font-bold text-zinc-900 dark:text-zinc-50">
                {syllabus.length}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200/80 bg-white/80 px-4 py-3 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-900/70">
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">Hands-On Labs</p>
              <p className="mt-0.5 text-lg font-bold text-indigo-600 dark:text-indigo-400">
                {labs.length}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200/80 bg-white/80 px-4 py-3 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-900/70">
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">Lab Effort</p>
              <p className="mt-0.5 text-lg font-bold text-zinc-900 dark:text-zinc-50">
                {totalLabMinutes > 0 ? `~${totalLabMinutes}m` : 'Self-paced'}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200/80 bg-white/80 px-4 py-3 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-900/70">
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">Credential</p>
              <p className="mt-0.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                Verifiable PDF
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content + Sticky Sidebar */}
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="grid gap-8 lg:grid-cols-3">
          <div className="min-w-0 space-y-10 lg:col-span-2">
            {/* Syllabus */}
            <section>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                    Course Syllabus
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    Every chapter is indexed into pgvector for cited AI tutoring and auto-quizzes.
                  </p>
                </div>
                <Badge variant="neutral">
                  {syllabus.length} {syllabus.length === 1 ? 'chapter' : 'chapters'}
                </Badge>
              </div>

              <div className="mt-4 divide-y divide-zinc-200/80 overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-2xs dark:divide-zinc-800/80 dark:border-zinc-800/90 dark:bg-zinc-900/80">
                {syllabus.map((chapter) => (
                  <div
                    key={chapter.id}
                    className="flex flex-col items-start justify-between gap-3 px-4 py-4 transition-colors hover:bg-zinc-50/70 sm:flex-row sm:items-center sm:px-5 dark:hover:bg-zinc-800/40"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-100 font-mono text-xs font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {String(chapter.position).padStart(2, '0')}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          {chapter.title}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                          {chapter.chunkCount > 0
                            ? `AI Indexed · ${chapter.chunkCount} chunks`
                            : `Status: ${chapter.indexStatus}`}
                        </p>
                      </div>
                    </div>
                    {chapter.isFreePreview ? (
                      <Link
                        href={`/learn/${course.slug}/${chapter.slug}`}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Free preview
                      </Link>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs text-zinc-400">
                        <Lock className="h-3.5 w-3.5" />
                        Enrolled only
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Hands-On Labs */}
            {labs.length > 0 && (
              <MotionReveal className="cv-auto-section">
                <section>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                      Hands-On Projects &amp; Labs
                    </h2>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      Ship real deliverables and pass human creator code review to earn your certificate.
                    </p>
                  </div>
                  <Badge variant="accent">Build Proof of Skill</Badge>
                </div>

                <div className="mt-4 space-y-3.5">
                  {labs.map((lab) => (
                    <div
                      key={lab.id}
                      className="relative overflow-hidden rounded-2xl border border-zinc-200/90 bg-white p-5 pl-6 shadow-2xs dark:border-zinc-800/90 dark:bg-zinc-900/80"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-indigo-500 to-violet-500"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                          <Wrench className="h-3.5 w-3.5" />
                          Project Lab {String(lab.position).padStart(2, '0')}
                        </span>
                        <div className="flex items-center gap-3 font-mono text-xs text-zinc-500">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            ~{lab.estimatedMinutes} min
                          </span>
                          <Badge variant="neutral">{lab.deliverableCount} deliverables</Badge>
                        </div>
                      </div>
                      <h3 className="mt-2 text-base font-semibold text-zinc-900 dark:text-zinc-50">
                        {lab.title}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {lab.summary}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
              </MotionReveal>
            )}

            <LazyCourseReviews courseSlug={course.slug} />
          </div>

          {/* Sticky Access Card */}
          <aside className="min-w-0">
            <Card className="sticky top-20 overflow-hidden shadow-md">
              <div
                aria-hidden="true"
                className="h-1.5 w-full bg-gradient-to-r from-indigo-600 via-violet-500 to-emerald-500"
              />
              <CardHeader>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  {course.priceIdr <= 0 ? 'Free starter playbook' : 'One-time lifetime access'}
                </p>
                <CardTitle className="font-mono text-3xl font-extrabold">
                  {formatIdr(course.priceIdr)}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-5">
                <CourseAccessCta
                  slug={course.slug}
                  priceIdr={course.priceIdr}
                  hasFreePreview={hasFreePreview}
                />
                <ul className="space-y-3 border-t border-zinc-100 pt-4 text-xs leading-relaxed text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>Full Markdown chapters, personal study notes, bookmarks &amp; PDFs</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>Hands-on engineering labs with 48h creator review &amp; feedback</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      Verifiable PDF &amp; LinkedIn certificate upon completing chapters
                      {labs.length > 0 ? ' & passing labs' : ''}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                    <span>Course-scoped AI Tutor with chapter citations &amp; Auto-Quizzes</span>
                  </li>
                </ul>
              </CardContent>
            </Card>
          </aside>
        </div>
      </div>
    </div>
  );
}
