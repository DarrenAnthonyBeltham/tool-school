import { Badge, Button, Card, Progress } from '@tool-school/ui';
import { ArrowRight, Award, CheckCircle2, Clock, Download, ExternalLink, Wrench } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CertificateVisibilityToggle } from '@/components/certificate-visibility-toggle';
import { CopyLinkButton } from '@/components/copy-link-button';
import { ReferralShareCard } from '@/components/referral-share-card';
import { apiAuthServerFetch, getServerSession } from '@/lib/api-server';
import type { BillingOverviewResponse, CertificateRecord } from '@/lib/api-types';
import { formatCourseLevel } from '@/lib/format';

export default async function MyLearningPage() {
  const user = await getServerSession();
  if (!user) {
    redirect('/login?next=/learn');
  }

  const [overview, certPayload] = await Promise.all([
    apiAuthServerFetch<BillingOverviewResponse>('/api/billing/overview').catch(() => null),
    apiAuthServerFetch<{ items: CertificateRecord[] }>('/api/certificates/mine').catch(
      () => null
    )
  ]);

  const ownedCourses = overview?.ownedCourses ?? [];
  const earnedCertificates = certPayload?.items ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            My Learning
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Pick up your enrolled playbooks, finish hands-on labs, and share your verified certificates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CopyLinkButton path={`/u/${user.id}`} label="Copy Portfolio Link" />
          <Button variant="outline" size="sm" asChild>
            <Link href={`/u/${user.id}`}>
              Public Portfolio
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href="/courses">Browse Catalog</Link>
          </Button>
        </div>
      </div>

      {ownedCourses.length === 0 ? (
        <Card className="p-10 text-center">
          <p className="text-base font-medium text-zinc-900 dark:text-zinc-100">
            No enrolled courses yet
          </p>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Start with our free hands-on starter lab or unlock a full technical playbook.
          </p>
          <Button className="mt-5" asChild>
            <Link href="/courses">Explore Courses</Link>
          </Button>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ownedCourses.map((course) => {
            const totalChapters = course.totalChapters ?? 0;
            const completedChapters = course.completedChapters ?? 0;
            const percent =
              totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0;
            const totalLabs = course.totalLabs ?? 0;
            const passedLabs = course.passedLabs ?? 0;
            const pendingLabs = course.pendingReviewLabs ?? 0;
            const revisionLabs = course.needsRevisionLabs ?? 0;
            const chaptersDone = totalChapters > 0 && completedChapters >= totalChapters;
            const labsDone = passedLabs >= totalLabs;

            const continueHref =
              chaptersDone && !labsDone && totalLabs > 0 && course.nextChapterSlug
                ? `/learn/${course.courseSlug}/${course.nextChapterSlug}?view=labs`
                : `/learn/${course.courseSlug}`;

            const ctaLabel = course.certificateCode
              ? 'Review Course'
              : chaptersDone && !labsDone && totalLabs > 0
                ? 'Open Labs'
                : completedChapters > 0
                  ? 'Resume'
                  : 'Start';

            return (
              <Card key={course.enrollmentId} className="flex flex-col justify-between p-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="neutral">{course.category}</Badge>
                    <Badge variant="accent">{formatCourseLevel(course.level)}</Badge>
                    {course.certificateCode && (
                      <Badge variant="success">
                        <Award className="h-3 w-3" />
                        Certified
                      </Badge>
                    )}
                  </div>
                  <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                    {course.courseTitle}
                  </h2>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-zinc-500">
                      <span>
                        {completedChapters}/{totalChapters} chapters
                      </span>
                      <span className="font-mono">{percent}%</span>
                    </div>
                    <Progress value={percent} />
                  </div>

                  {totalLabs > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {labsDone ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {passedLabs}/{totalLabs} labs creator-verified
                        </span>
                      ) : revisionLabs > 0 ? (
                        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                          <Wrench className="h-3.5 w-3.5" />
                          {revisionLabs} lab revision requested
                        </span>
                      ) : pendingLabs > 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                          <Clock className="h-3.5 w-3.5" />
                          {pendingLabs} lab pending review
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-zinc-500">
                          <Wrench className="h-3.5 w-3.5" />
                          {passedLabs}/{totalLabs} hands-on labs passed
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                  {course.certificateCode ? (
                    <Link
                      href={`/certificates/${course.certificateCode}`}
                      className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      View Certificate
                    </Link>
                  ) : chaptersDone && labsDone ? (
                    <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      Ready to claim certificate
                    </span>
                  ) : (
                    <span className="text-xs text-zinc-500">In progress</span>
                  )}
                  <Button size="sm" asChild>
                    <Link href={continueHref}>
                      {ctaLabel}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Award className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
            Verified Certificates ({earnedCertificates.length})
          </h2>
        </div>

        {earnedCertificates.length === 0 ? (
          <Card className="p-8 text-center">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Complete all chapters and pass creator review on all required hands-on labs in any enrolled course to claim your verifiable PDF &amp; LinkedIn completion certificate.
            </p>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {earnedCertificates.map((cert) => (
              <Card key={cert.id} className="flex flex-col justify-between gap-4 p-5">
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="success">Verified</Badge>
                      <span className="font-mono text-xs text-zinc-500">
                        {cert.certificateCode}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-semibold text-zinc-900 dark:text-zinc-50">
                      {cert.courseTitle}
                    </h3>
                    <p className="mt-1 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                      {cert.completedChapters} chapters
                      {cert.completedLabs > 0 ? ` · ${cert.completedLabs} creator-verified lab(s)` : ''}
                      {cert.averageQuizScore !== null ? ` · Avg Quiz ${cert.averageQuizScore}%` : ''}
                    </p>
                  </div>
                  <CertificateVisibilityToggle
                    certificateCode={cert.certificateCode}
                    initialIsPublic={cert.isPublic ?? true}
                  />
                </div>

                <div className="flex items-center gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                  <Button size="sm" variant="outline" asChild className="flex-1">
                    <Link href={`/certificates/${cert.certificateCode}`}>
                      Verify Page
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                  <Button size="sm" asChild>
                    <a
                      href={`/api/certificates/${encodeURIComponent(cert.certificateCode)}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      PDF
                    </a>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <ReferralShareCard />
    </div>
  );
}
