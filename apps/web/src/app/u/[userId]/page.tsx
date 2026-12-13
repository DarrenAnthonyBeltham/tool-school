import type { CourseLevel, UserRole } from '@tool-school/shared';
import { Badge, Button, Card, CardContent, CardFooter, CardHeader, CardTitle } from '@tool-school/ui';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  ShieldCheck
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { CopyLinkButton } from '@/components/copy-link-button';
import { CourseCard } from '@/components/course-card';
import { AmbientAurora } from '@/components/motion-primitives';
import { apiPublicServerFetch } from '@/lib/api-server';
import { getInitials } from '@/lib/course-visuals';
import { formatCourseLevel, formatDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

interface PortfolioResponse {
  profile: {
    id: string;
    name: string;
    role?: UserRole;
    memberSince: string;
  };
  authoredCourses?: Array<{
    id: string;
    slug: string;
    title: string;
    summary: string;
    category: string;
    level: CourseLevel;
    priceIdr: number;
    chapterCount: number;
    labCount: number;
    enrolledCount: number;
  }>;
  certificates: Array<{
    id: string;
    certificateCode: string;
    courseTitle: string;
    courseSlug: string;
    category: string;
    level: CourseLevel;
    completedChapters: number;
    averageQuizScore: number | null;
    completedLabs: number;
    issuedAt: string;
  }>;
  showcasedLabs: Array<{
    id: string;
    labTitle: string;
    labSummary: string;
    courseSlug: string;
    courseTitle: string;
    courseCategory: string;
    courseLevel: CourseLevel;
    repoUrl: string;
    liveUrl: string | null;
    reviewedAt: string | null;
  }>;
}

const getPortfolioCached = cache(async (userId: string) =>
  apiPublicServerFetch<PortfolioResponse>(
    `/api/certificates/portfolio/${encodeURIComponent(userId)}`,
    { revalidate: 60 }
  ).catch(() => null)
);

export async function generateMetadata({
  params
}: {
  params: Promise<{ userId: string }>;
}): Promise<Metadata> {
  const { userId } = await params;
  const data = await getPortfolioCached(userId);

  if (!data) {
    return {
      title: 'Learner Portfolio Not Found',
      robots: { index: false, follow: false }
    };
  }

  return {
    title: `${data.profile.name} — Verified Proof-of-Work Portfolio`,
    description: `${data.certificates.length} verified certificate(s) and ${data.showcasedLabs.length} creator-reviewed hands-on engineering lab(s) on Tool School.`
  };
}

export default async function PublicPortfolioPage({
  params
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  const data = await getPortfolioCached(userId);

  if (!data) {
    notFound();
  }

  const authoredCourses = data.authoredCourses ?? [];

  return (
    <div className="flex flex-col">
      <section className="relative overflow-hidden border-b border-zinc-200/80 bg-hero-atmosphere dark:border-zinc-800/80">
        <AmbientAurora variant="compact" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-grid-subtle [mask-image:linear-gradient(to_bottom,white,transparent_95%)]"
        />
        <div className="animate-hero-enter relative mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-6 px-4 py-10 sm:px-6 sm:py-12">
          <div className="flex items-start gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 font-mono text-xl font-bold text-white shadow-md shadow-indigo-600/20">
              {getInitials(data.profile.name)}
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success">
                  <ShieldCheck className="h-3 w-3" />
                  Verified Engineer Portfolio
                </Badge>
                {data.profile.role === 'CREATOR' || authoredCourses.length > 0 ? (
                  <Badge variant="accent">Course Creator</Badge>
                ) : null}
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-50">
                {data.profile.name}
              </h1>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Member since {formatDate(data.profile.memberSince)}
                {authoredCourses.length > 0
                  ? ` · ${authoredCourses.length} published playbook(s)`
                  : ''}
                {` · ${data.certificates.length} public certificate(s) · ${data.showcasedLabs.length} showcased lab build(s)`}
              </p>
            </div>
          </div>
          <CopyLinkButton path={`/u/${data.profile.id}`} label="Copy Portfolio Link" />
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl space-y-12 px-4 py-10 sm:px-6">
        {authoredCourses.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                Published Engineering Playbooks ({authoredCourses.length})
              </h2>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {authoredCourses.map((course) => (
                <CourseCard
                  key={course.id}
                  course={{
                    ...course,
                    creatorName: data.profile.name
                  }}
                />
              ))}
            </div>
          </section>
        )}

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Award className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
            Verified Certificates ({data.certificates.length})
          </h2>
        </div>

        {data.certificates.length === 0 ? (
          <Card className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
            No public certificates listed yet.
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {data.certificates.map((cert) => (
              <Card key={cert.id} className="flex flex-col justify-between p-5">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="neutral">{cert.category}</Badge>
                      <Badge variant="accent">{formatCourseLevel(cert.level)}</Badge>
                    </div>
                    <span className="font-mono text-xs text-zinc-500">{cert.certificateCode}</span>
                  </div>
                  <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                    {cert.courseTitle}
                  </h3>
                  <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                    {cert.completedChapters} chapters
                    {cert.completedLabs > 0 ? ` · ${cert.completedLabs} creator-verified lab(s)` : ''}
                    {cert.averageQuizScore !== null ? ` · Avg Quiz ${cert.averageQuizScore}%` : ''}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 dark:border-zinc-800">
                  <span className="text-xs text-zinc-400">Issued {formatDate(cert.issuedAt)}</span>
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/certificates/${cert.certificateCode}`}>Verify Credential</Link>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
            Creator-Verified Lab Builds ({data.showcasedLabs.length})
          </h2>
        </div>

        {data.showcasedLabs.length === 0 ? (
          <Card className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
            No public hands-on lab builds showcased yet.
          </Card>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {data.showcasedLabs.map((item) => (
              <Card key={item.id} className="flex flex-col justify-between">
                <CardHeader className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="neutral">{item.courseCategory}</Badge>
                    <Badge variant="accent">{formatCourseLevel(item.courseLevel)}</Badge>
                  </div>
                  <CardTitle className="text-base">{item.labTitle}</CardTitle>
                  {item.reviewedAt && (
                    <p className="text-xs text-zinc-500">
                      Creator-verified {formatDate(item.reviewedAt)}
                    </p>
                  )}
                </CardHeader>
                <CardContent className="space-y-2">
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
                <CardFooter className="flex flex-wrap gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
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
              </Card>
            ))}
          </div>
        )}
      </section>
      </div>
    </div>
  );
}
