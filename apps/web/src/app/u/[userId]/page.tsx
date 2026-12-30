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
      <section className="border-b border-black/10 bg-[#f2efe9] dark:border-white/10 dark:bg-[#101113]">
        <div className="animate-hero-enter mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-6 px-4 py-10 sm:px-6 sm:py-12">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#1a1917] font-mono text-lg font-medium text-[#f8f6f1] dark:bg-[#eceae4] dark:text-[#151618]">
              {getInitials(data.profile.name)}
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success">
                  <ShieldCheck className="h-3 w-3" strokeWidth={1.75} />
                  Verified engineer portfolio
                </Badge>
                {data.profile.role === 'CREATOR' || authoredCourses.length > 0 ? (
                  <Badge variant="accent">Course creator</Badge>
                ) : null}
              </div>
              <h1 className="font-display text-3xl font-normal tracking-[-0.025em] text-[#1a1917] dark:text-[#eceae4]">
                {data.profile.name}
              </h1>
              <p className="text-xs text-[#57534e] tabular-nums dark:text-[#a4a096]">
                Member since {formatDate(data.profile.memberSince)}
                {authoredCourses.length > 0
                  ? ` · ${authoredCourses.length} published playbook(s)`
                  : ''}
                {` · ${data.certificates.length} public certificate(s) · ${data.showcasedLabs.length} showcased lab build(s)`}
              </p>
            </div>
          </div>
          <CopyLinkButton path={`/u/${data.profile.id}`} label="Copy portfolio link" />
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl space-y-12 px-4 py-10 sm:px-6">
        {authoredCourses.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]" strokeWidth={1.5} />
              <h2 className="font-display text-2xl font-normal tracking-[-0.02em] text-[#1a1917] dark:text-[#eceae4]">
                Published engineering playbooks{' '}
                <span className="font-mono text-sm text-[#6f6a63] tabular-nums dark:text-[#848078]">
                  ({authoredCourses.length})
                </span>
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
            <Award className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]" strokeWidth={1.5} />
            <h2 className="font-display text-2xl font-normal tracking-[-0.02em] text-[#1a1917] dark:text-[#eceae4]">
              Verified certificates{' '}
              <span className="font-mono text-sm text-[#6f6a63] tabular-nums dark:text-[#848078]">
                ({data.certificates.length})
              </span>
            </h2>
          </div>

          {data.certificates.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[#57534e] dark:text-[#a4a096]">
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
                      <span className="font-mono text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                        {cert.certificateCode}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-[#1a1917] dark:text-[#eceae4]">
                      {cert.courseTitle}
                    </h3>
                    <p className="font-mono text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                      {cert.completedChapters} chapters
                      {cert.completedLabs > 0 ? ` · ${cert.completedLabs} creator-verified lab(s)` : ''}
                      {cert.averageQuizScore !== null ? ` · Avg Quiz ${cert.averageQuizScore}%` : ''}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-black/10 pt-3 dark:border-white/10">
                    <span className="text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                      Issued {formatDate(cert.issuedAt)}
                    </span>
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/certificates/${cert.certificateCode}`}>Verify credential</Link>
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#15803d] dark:text-[#4ade80]" strokeWidth={1.5} />
            <h2 className="font-display text-2xl font-normal tracking-[-0.02em] text-[#1a1917] dark:text-[#eceae4]">
              Creator-verified lab builds{' '}
              <span className="font-mono text-sm text-[#6f6a63] tabular-nums dark:text-[#848078]">
                ({data.showcasedLabs.length})
              </span>
            </h2>
          </div>

          {data.showcasedLabs.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[#57534e] dark:text-[#a4a096]">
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
                      <p className="text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                        Creator-verified {formatDate(item.reviewedAt)}
                      </p>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-2">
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
                  <CardFooter className="flex flex-wrap gap-2 border-t border-black/10 pt-3 dark:border-white/10">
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
                </Card>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
