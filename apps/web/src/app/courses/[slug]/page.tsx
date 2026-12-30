import { Badge, Card, CardContent, CardHeader, CardTitle } from '@tool-school/ui';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  Lock,
  MessageSquareText,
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
import { MotionReveal } from '@/components/motion-primitives';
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

      {/* Course Hero Band */}
      <section className="border-b border-black/10 bg-[#f2efe9] dark:border-white/10 dark:bg-[#101113]">
        <div className="animate-hero-enter mx-auto max-w-6xl px-4 pb-10 pt-8 sm:px-6">
          <nav
            aria-label="Breadcrumb"
            className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-[#6f6a63] dark:text-[#848078]"
          >
            <Link href="/courses" className="hover:text-[#1a1917] dark:hover:text-[#eceae4]">
              Courses
            </Link>
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            <Link
              href={`/courses?category=${encodeURIComponent(course.category)}`}
              className="hover:text-[#1a1917] dark:hover:text-[#eceae4]"
            >
              {course.category}
            </Link>
          </nav>

          <div className="max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-black/10 bg-[#fdfcf9] px-2.5 py-0.5 text-xs font-medium text-[#57534e] dark:border-white/10 dark:bg-[#1b1d20] dark:text-[#a4a096]">
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${theme.dotColor}`} />
                {course.category}
              </span>
              <Badge variant="accent">{formatCourseLevel(course.level)}</Badge>
              {course.priceIdr <= 0 && <Badge variant="success">Free starter playbook</Badge>}
            </div>

            <h1 className="font-display text-3xl font-normal leading-[1.1] tracking-[-0.025em] text-[#1a1917] sm:text-4xl lg:text-[2.65rem] dark:text-[#eceae4]">
              {course.title}
            </h1>

            <p className="text-base leading-relaxed text-[#57534e] dark:text-[#a4a096]">
              {course.summary}
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-sm text-[#57534e] dark:text-[#a4a096]">
              <Link
                href={`/u/${course.creatorId}`}
                className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-[#fdfcf9] py-1 pl-1 pr-3 text-xs font-medium text-[#1a1917] transition-colors hover:border-black/25 hover:text-[#1d4ed8] dark:border-white/10 dark:bg-[#1b1d20] dark:text-[#eceae4] dark:hover:border-white/25 dark:hover:text-[#60a5fa]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1a1917] font-mono text-[11px] font-medium text-[#f8f6f1] dark:bg-[#eceae4] dark:text-[#151618]">
                  {getInitials(course.creatorName)}
                </span>
                <span>{course.creatorName}</span>
              </Link>

              {reviewSummary.reviewCount > 0 && reviewSummary.averageRating !== null && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                  <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
                  {reviewSummary.averageRating.toFixed(1)}{' '}
                  <span className="font-normal text-[#6f6a63] dark:text-[#848078]">
                    ({reviewSummary.reviewCount}{' '}
                    {reviewSummary.reviewCount === 1 ? 'review' : 'reviews'})
                  </span>
                </span>
              )}

              {enrolledCount > 0 && (
                <span className="inline-flex items-center gap-1.5 text-xs tabular-nums">
                  <Users className="h-3.5 w-3.5 text-[#6f6a63] dark:text-[#848078]" strokeWidth={1.5} />
                  {enrolledCount} enrolled {enrolledCount === 1 ? 'engineer' : 'engineers'}
                </span>
              )}
            </div>
          </div>

          {/* Mobile & Tablet Inline Access Card (visible below lg) */}
          <div className="mt-6 rounded-xl border border-black/10 bg-[#fdfcf9] p-4 lg:hidden dark:border-white/10 dark:bg-[#1b1d20]">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">
                {course.priceIdr <= 0 ? 'Free starter playbook' : 'One-time lifetime access'}
              </p>
              <p className="font-mono text-2xl font-semibold text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                {course.priceIdr <= 0 ? 'Free' : formatIdr(course.priceIdr)}
              </p>
            </div>
            <CourseAccessCta
              slug={course.slug}
              priceIdr={course.priceIdr}
              hasFreePreview={hasFreePreview}
            />
          </div>

          {/* Quick Facts Strip */}
          <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-black/10 bg-[#fdfcf9] px-4 py-3 dark:border-white/10 dark:bg-[#1b1d20]">
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">Chapters</p>
              <p className="mt-0.5 font-mono text-lg font-semibold text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                {syllabus.length}
              </p>
            </div>
            <div className="rounded-xl border border-black/10 bg-[#fdfcf9] px-4 py-3 dark:border-white/10 dark:bg-[#1b1d20]">
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">Hands-on labs</p>
              <p className="mt-0.5 font-mono text-lg font-semibold text-[#1d4ed8] tabular-nums dark:text-[#60a5fa]">
                {labs.length}
              </p>
            </div>
            <div className="rounded-xl border border-black/10 bg-[#fdfcf9] px-4 py-3 dark:border-white/10 dark:bg-[#1b1d20]">
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">Lab effort</p>
              <p className="mt-0.5 font-mono text-lg font-semibold text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                {totalLabMinutes > 0 ? `~${totalLabMinutes}m` : 'Self-paced'}
              </p>
            </div>
            <div className="rounded-xl border border-black/10 bg-[#fdfcf9] px-4 py-3 dark:border-white/10 dark:bg-[#1b1d20]">
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">Credential</p>
              <p className="mt-1 text-sm font-medium text-[#15803d] dark:text-[#4ade80]">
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
                  <h2 className="font-display text-2xl font-normal tracking-[-0.02em] text-[#1a1917] dark:text-[#eceae4]">
                    Course syllabus
                  </h2>
                  <p className="mt-0.5 text-xs text-[#6f6a63] dark:text-[#848078]">
                    Every chapter is indexed into pgvector for cited AI tutoring and auto-quizzes.
                  </p>
                </div>
                <Badge variant="neutral">
                  {syllabus.length} {syllabus.length === 1 ? 'chapter' : 'chapters'}
                </Badge>
              </div>

              <div className="mt-4 divide-y divide-black/10 overflow-hidden rounded-xl border border-black/10 bg-[#fdfcf9] dark:divide-white/10 dark:border-white/10 dark:bg-[#1b1d20]">
                {syllabus.map((chapter) => (
                  <div
                    key={chapter.id}
                    className="flex flex-col items-start justify-between gap-3 px-4 py-4 transition-colors hover:bg-[#f2efe9]/60 sm:flex-row sm:items-center sm:px-5 dark:hover:bg-[#24262b]/60"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-black/10 bg-[#f2efe9] font-mono text-xs font-medium text-[#57534e] tabular-nums dark:border-white/10 dark:bg-[#24262b] dark:text-[#a4a096]">
                        {String(chapter.position).padStart(2, '0')}
                      </span>
                      <div>
                        <p className="text-sm font-medium text-[#1a1917] dark:text-[#eceae4]">
                          {chapter.title}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                          {chapter.chunkCount > 0
                            ? `AI indexed · ${chapter.chunkCount} chunks`
                            : `Status: ${chapter.indexStatus}`}
                        </p>
                      </div>
                    </div>
                    {chapter.isFreePreview ? (
                      <Link
                        href={`/learn/${course.slug}/${chapter.slug}`}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#1d4ed8]/25 bg-[#1d4ed8]/[0.06] px-3 py-1.5 text-xs font-medium text-[#1d4ed8] transition-colors hover:bg-[#1d4ed8]/10 dark:border-[#60a5fa]/30 dark:bg-[#60a5fa]/10 dark:text-[#60a5fa] dark:hover:bg-[#60a5fa]/15"
                      >
                        <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
                        Free preview
                      </Link>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs text-[#6f6a63] dark:text-[#848078]">
                        <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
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
                      <h2 className="font-display text-2xl font-normal tracking-[-0.02em] text-[#1a1917] dark:text-[#eceae4]">
                        Hands-on projects &amp; labs
                      </h2>
                      <p className="mt-0.5 text-xs text-[#6f6a63] dark:text-[#848078]">
                        Deliver production code and pass human creator review to earn your certificate.
                      </p>
                    </div>
                    <Badge variant="accent">Build proof of skill</Badge>
                  </div>

                  <div className="mt-4 space-y-3.5">
                    {labs.map((lab) => (
                      <div
                        key={lab.id}
                        className="relative overflow-hidden rounded-xl border border-black/10 bg-[#fdfcf9] p-5 pl-6 dark:border-white/10 dark:bg-[#1b1d20]"
                      >
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-0 left-0 w-0.5 bg-[#1d4ed8] dark:bg-[#60a5fa]"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#1d4ed8] tabular-nums dark:text-[#60a5fa]">
                            <Wrench className="h-3.5 w-3.5" strokeWidth={1.5} />
                            Project Lab {String(lab.position).padStart(2, '0')}
                          </span>
                          <div className="flex items-center gap-3 font-mono text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                              ~{lab.estimatedMinutes} min
                            </span>
                            <Badge variant="neutral">{lab.deliverableCount} deliverables</Badge>
                          </div>
                        </div>
                        <h3 className="mt-2 text-base font-semibold text-[#1a1917] dark:text-[#eceae4]">
                          {lab.title}
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-[#57534e] dark:text-[#a4a096]">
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

          {/* Sticky Access Card (Desktop) */}
          <aside className="hidden min-w-0 lg:block">
            <Card className="sticky top-20 overflow-hidden">
              <div
                aria-hidden="true"
                className="h-0.5 w-full bg-[#1d4ed8] dark:bg-[#60a5fa]"
              />
              <CardHeader>
                <p className="text-xs text-[#6f6a63] dark:text-[#848078]">
                  {course.priceIdr <= 0 ? 'Free starter playbook' : 'One-time lifetime access'}
                </p>
                <CardTitle className="font-mono text-3xl font-semibold tabular-nums">
                  {course.priceIdr <= 0 ? 'Free' : formatIdr(course.priceIdr)}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-5">
                <CourseAccessCta
                  slug={course.slug}
                  priceIdr={course.priceIdr}
                  hasFreePreview={hasFreePreview}
                />
                <ul className="space-y-3 border-t border-black/10 pt-4 text-xs leading-relaxed text-[#57534e] dark:border-white/10 dark:text-[#a4a096]">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803d] dark:text-[#4ade80]" strokeWidth={1.5} />
                    <span>Full Markdown chapters, personal study notes, bookmarks &amp; PDFs</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803d] dark:text-[#4ade80]" strokeWidth={1.5} />
                    <span>Hands-on engineering labs with 48h creator review &amp; feedback</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803d] dark:text-[#4ade80]" strokeWidth={1.5} />
                    <span>
                      Verifiable PDF &amp; LinkedIn certificate upon completing chapters
                      {labs.length > 0 ? ' & passing labs' : ''}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-[#1d4ed8] dark:text-[#60a5fa]" strokeWidth={1.5} />
                    <span>Course-scoped AI tutor with chapter citations &amp; auto-quizzes</span>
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
