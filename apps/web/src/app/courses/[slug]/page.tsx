import { Badge, Card, CardContent, CardHeader, CardTitle } from '@tool-school/ui';
import { BookOpen, Eye, Lock } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CourseAccessCta } from '@/components/course-access-cta';
import { apiPublicServerFetch } from '@/lib/api-server';
import type { CourseDetailResponse } from '@/lib/api-types';
import { formatCourseLevel, formatIdr } from '@/lib/format';

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await apiPublicServerFetch<CourseDetailResponse>(`/api/courses/${slug}`, {
    revalidate: 300,
    tags: ['courses', `course:${slug}`]
  });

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
  const data = await apiPublicServerFetch<CourseDetailResponse>(`/api/courses/${slug}`, {
    revalidate: 300,
    tags: ['courses', `course:${slug}`]
  });

  if (!data) {
    notFound();
  }

  const { course, syllabus } = data;
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  const hasFreePreview = syllabus.some((chapter) => chapter.isFreePreview);

  const courseJsonLd = {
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(courseJsonLd) }}
      />

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">{course.category}</Badge>
            <Badge variant="accent">{formatCourseLevel(course.level)}</Badge>
            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
              {syllabus.length} chapters
            </span>
          </div>

          <h1 className="mt-4 text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl dark:text-zinc-50">
            {course.title}
          </h1>

          <p className="mt-4 text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
            {course.summary}
          </p>

          <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">
            Authored by{' '}
            <span className="font-medium text-zinc-900 dark:text-zinc-100">
              {course.creatorName}
            </span>
          </p>

          <section className="mt-10">
            <h2 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              Course Syllabus
            </h2>
            <div className="mt-4 divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
              {syllabus.map((chapter) => (
                <div
                  key={chapter.id}
                  className="flex items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="flex items-center gap-3.5">
                    <span className="font-mono text-xs text-zinc-400">
                      {String(chapter.position).padStart(2, '0')}
                    </span>
                    <div>
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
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
                      href={`/learn/${course.slug}?chapter=${chapter.slug}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Free preview
                    </Link>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
                      <Lock className="h-3.5 w-3.5" />
                      Enrolled only
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside>
          <Card className="sticky top-20">
            <CardHeader>
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                One-time lifetime access
              </p>
              <CardTitle className="font-mono text-2xl">
                {formatIdr(course.priceIdr)}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <CourseAccessCta
                slug={course.slug}
                priceIdr={course.priceIdr}
                hasFreePreview={hasFreePreview}
              />
              <ul className="space-y-2.5 border-t border-zinc-100 pt-4 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
                <li className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Full Markdown chapters + attached PDFs
                </li>
                <li className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Course-scoped AI Tutor with chapter citations
                </li>
                <li className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Auto-generated chapter mastery quizzes
                </li>
              </ul>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}