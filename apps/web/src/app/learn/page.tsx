import { Badge, Button, Card, Progress } from '@tool-school/ui';
import {
  ArrowRight,
  Award,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  NotebookPen,
  Wrench
} from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CertificateVisibilityToggle } from '@/components/certificate-visibility-toggle';
import { CopyLinkButton } from '@/components/copy-link-button';
import { MotionReveal } from '@/components/motion-primitives';
import { ReferralShareCard } from '@/components/referral-share-card';
import { getPublicApiUrl } from '@/lib/api-client';
import {
  apiAuthServerFetch,
  getServerSession,
  hasServerSessionCookie
} from '@/lib/api-server';
import type {
  BillingOverviewResponse,
  BookmarkNoteRecord,
  CertificateRecord
} from '@/lib/api-types';
import { getCategoryVisualTheme } from '@/lib/course-visuals';
import { formatCourseLevel, formatDate } from '@/lib/format';

export default async function MyLearningPage() {
  const hasCookie = await hasServerSessionCookie();
  if (!hasCookie) {
    redirect('/login?next=/learn');
  }

  const [user, overview, certPayload, bookmarksPayload, masteryPayload] = await Promise.all([
    getServerSession(),
    apiAuthServerFetch<BillingOverviewResponse>('/api/billing/overview').catch(() => null),
    apiAuthServerFetch<{ items: CertificateRecord[] }>('/api/certificates/mine').catch(
      () => null
    ),
    apiAuthServerFetch<{ items: BookmarkNoteRecord[] }>('/api/learn/bookmarks').catch(
      () => null
    ),
    apiAuthServerFetch<{
      courses: Array<{
        courseId: string;
        courseSlug: string;
        courseTitle: string;
        completedChapters: number;
        totalChapters: number;
        averageQuizScore: number | null;
        masteryScore: number;
      }>;
      reviewQueue: Array<{
        courseSlug: string;
        courseTitle: string;
        chapterId: string;
        chapterSlug: string;
        chapterTitle: string;
        chapterPosition: number;
        quizScore: number | null;
        reason: 'LOW_QUIZ_SCORE' | 'SPACED_REPETITION_DUE';
      }>;
    }>('/api/learn/mastery').catch(() => null)
  ]);

  if (!user) {
    redirect('/login?next=/learn');
  }

  const ownedCourses = overview?.ownedCourses ?? [];
  const earnedCertificates = certPayload?.items ?? [];
  const savedItems = bookmarksPayload?.items ?? [];
  const reviewQueue = masteryPayload?.reviewQueue ?? [];

  const totalChaptersCompleted = ownedCourses.reduce(
    (sum, item) => sum + (item.completedChapters ?? 0),
    0
  );
  const totalChaptersEnrolled = ownedCourses.reduce(
    (sum, item) => sum + (item.totalChapters ?? 0),
    0
  );
  const totalLabsPassed = ownedCourses.reduce((sum, item) => sum + (item.passedLabs ?? 0), 0);

  return (
    <div className="flex flex-col">
      {/* Learning Hub Hero Header */}
      <section className="border-b border-black/10 bg-[#f2efe9] dark:border-white/10 dark:bg-[#101113]">
        <div className="animate-hero-enter mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <p className="font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
                {user.name}
              </p>
              <h1 className="font-display text-3xl font-normal tracking-[-0.025em] text-[#1a1917] sm:text-4xl dark:text-[#eceae4]">
                My learning
              </h1>
              <p className="text-sm text-[#57534e] dark:text-[#a4a096]">
                Continue your playbooks, revisit saved study notes, and track creator-verified labs.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <CopyLinkButton path={`/u/${user.id}`} label="Copy portfolio link" />
              <Button variant="outline" size="sm" asChild>
                <Link href={`/u/${user.id}`}>
                  Public portfolio
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                </Link>
              </Button>
              <Button size="sm" asChild>
                <Link href="/courses">Browse catalog</Link>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-black/10 bg-[#fdfcf9] px-4 py-3 dark:border-white/10 dark:bg-[#1b1d20]">
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">
                Enrolled playbooks
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                {ownedCourses.length}
              </p>
            </div>
            <div className="rounded-xl border border-black/10 bg-[#fdfcf9] px-4 py-3 dark:border-white/10 dark:bg-[#1b1d20]">
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">
                Chapters completed
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#1d4ed8] tabular-nums dark:text-[#60a5fa]">
                {totalChaptersCompleted}
                {totalChaptersEnrolled > 0 && (
                  <span className="text-xs font-normal text-[#6f6a63] dark:text-[#848078]">
                    /{totalChaptersEnrolled}
                  </span>
                )}
              </p>
            </div>
            <div className="rounded-xl border border-black/10 bg-[#fdfcf9] px-4 py-3 dark:border-white/10 dark:bg-[#1b1d20]">
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">
                Labs verified
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#15803d] tabular-nums dark:text-[#4ade80]">
                {totalLabsPassed}
              </p>
            </div>
            <div className="rounded-xl border border-black/10 bg-[#fdfcf9] px-4 py-3 dark:border-white/10 dark:bg-[#1b1d20]">
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">
                Certificates
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                {earnedCertificates.length}
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl space-y-12 px-4 py-10 sm:px-6">
        {/* Enrolled Courses */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]" strokeWidth={1.5} />
            <h2 className="font-display text-2xl font-normal tracking-[-0.02em] text-[#1a1917] dark:text-[#eceae4]">
              Enrolled playbooks{' '}
              <span className="font-mono text-sm text-[#6f6a63] tabular-nums dark:text-[#848078]">
                ({ownedCourses.length})
              </span>
            </h2>
          </div>

          {ownedCourses.length === 0 ? (
            <Card className="p-12 text-center">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-black/10 bg-[#f2efe9] text-[#57534e] dark:border-white/10 dark:bg-[#24262b] dark:text-[#a4a096]">
                <BookOpen className="h-5 w-5" strokeWidth={1.5} />
              </div>
              <p className="mt-4 text-base font-medium text-[#1a1917] dark:text-[#eceae4]">
                No enrolled courses yet
              </p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-[#57534e] dark:text-[#a4a096]">
                Start with our free hands-on starter lab or unlock a full technical playbook.
              </p>
              <Button className="mt-5" asChild>
                <Link href="/courses">
                  Explore courses
                  <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                </Link>
              </Button>
            </Card>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {ownedCourses.map((course, idx) => {
                const theme = getCategoryVisualTheme(course.category);
                const totalChapters = course.totalChapters ?? 0;
                const completedChapters = course.completedChapters ?? 0;
                const percent =
                  totalChapters > 0
                    ? Math.round((completedChapters / totalChapters) * 100)
                    : 0;
                const totalLabs = course.totalLabs ?? 0;
                const passedLabs = course.passedLabs ?? 0;
                const pendingLabs = course.pendingReviewLabs ?? 0;
                const revisionLabs = course.needsRevisionLabs ?? 0;
                const chaptersDone =
                  totalChapters > 0 && completedChapters >= totalChapters;
                const labsDone = passedLabs >= totalLabs;

                const continueHref =
                  chaptersDone && !labsDone && totalLabs > 0 && course.nextChapterSlug
                    ? `/learn/${course.courseSlug}/${course.nextChapterSlug}?view=labs`
                    : course.nextChapterSlug
                      ? `/learn/${course.courseSlug}/${course.nextChapterSlug}`
                      : `/learn/${course.courseSlug}`;

                const ctaLabel = course.certificateCode
                  ? 'Review course'
                  : chaptersDone && !labsDone && totalLabs > 0
                    ? 'Open labs'
                    : completedChapters > 0
                      ? 'Resume'
                      : 'Start';

                return (
                  <MotionReveal key={course.enrollmentId} delayMs={Math.min(idx * 45, 220)} className="h-full">
                    <div className="flex h-full flex-col justify-between overflow-hidden rounded-xl border border-black/10 bg-[#fdfcf9] transition-colors duration-150 hover:border-black/25 dark:border-white/10 dark:bg-[#1b1d20] dark:hover:border-white/25">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 bg-[#f2efe9]/60 px-5 py-3 dark:border-white/10 dark:bg-[#151618]">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#57534e] dark:text-[#a4a096]">
                            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${theme.dotColor}`} />
                            {course.category}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Badge variant="neutral">{formatCourseLevel(course.level)}</Badge>
                            {course.certificateCode && (
                              <Badge variant="success">
                                <Award className="h-3 w-3" strokeWidth={1.5} />
                                Certified
                              </Badge>
                            )}
                          </div>
                        </div>

                        <div className="space-y-3.5 p-5">
                          <h3 className="text-base font-semibold leading-snug text-[#1a1917] dark:text-[#eceae4]">
                            {course.courseTitle}
                          </h3>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                              <span>
                                {completedChapters}/{totalChapters} chapters
                              </span>
                              <span className="font-mono font-medium text-[#1a1917] dark:text-[#eceae4]">
                                {percent}%
                              </span>
                            </div>
                            <Progress value={percent} />
                          </div>

                          {totalLabs > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
                              {labsDone ? (
                                <span className="inline-flex items-center gap-1 font-medium text-[#15803d] dark:text-[#4ade80]">
                                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  {passedLabs}/{totalLabs} labs creator-verified
                                </span>
                              ) : revisionLabs > 0 ? (
                                <span className="inline-flex items-center gap-1 font-medium text-rose-700 dark:text-rose-400">
                                  <Wrench className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  {revisionLabs} lab revision requested
                                </span>
                              ) : pendingLabs > 0 ? (
                                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                                  <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  {pendingLabs} lab pending review
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[#6f6a63] dark:text-[#848078]">
                                  <Wrench className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  {passedLabs}/{totalLabs} hands-on labs passed
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-black/10 bg-[#f2efe9]/50 px-5 py-3.5 dark:border-white/10 dark:bg-[#151618]/60">
                        {course.certificateCode ? (
                          <Link
                            href={`/certificates/${course.certificateCode}`}
                            className="text-xs font-medium text-[#1d4ed8] hover:underline dark:text-[#60a5fa]"
                          >
                            View certificate
                          </Link>
                        ) : chaptersDone && labsDone ? (
                          <span className="text-xs font-medium text-[#1d4ed8] dark:text-[#60a5fa]">
                            Ready to claim certificate
                          </span>
                        ) : (
                          <span className="text-xs text-[#6f6a63] dark:text-[#848078]">In progress</span>
                        )}
                        <Button size="sm" asChild>
                          <Link href={continueHref}>
                            {ctaLabel}
                            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </Link>
                        </Button>
                      </div>
                    </div>
                  </MotionReveal>
                );
              })}
            </div>
          )}
        </section>

        {/* Adaptive Mastery & Spaced-Repetition Review Queue */}
        {reviewQueue.length > 0 && (
          <section className="cv-auto-section space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" strokeWidth={1.5} />
                <h2 className="font-display text-2xl font-normal tracking-[-0.02em] text-[#1a1917] dark:text-[#eceae4]">
                  Adaptive review queue{' '}
                  <span className="font-mono text-sm text-[#6f6a63] tabular-nums dark:text-[#848078]">
                    ({reviewQueue.length})
                  </span>
                </h2>
              </div>
              <Badge variant="warning">Spaced repetition</Badge>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {reviewQueue.map((item) => (
                <Card
                  key={`${item.courseSlug}:${item.chapterId}`}
                  className="flex flex-col justify-between gap-3 p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium text-[#1d4ed8] dark:text-[#60a5fa]">
                        {item.courseTitle}
                      </span>
                      <Badge
                        variant={item.reason === 'LOW_QUIZ_SCORE' ? 'danger' : 'warning'}
                      >
                        {item.reason === 'LOW_QUIZ_SCORE'
                          ? `Quiz ${item.quizScore}%`
                          : 'Due for review'}
                      </Badge>
                    </div>
                    <p className="text-sm font-medium text-[#1a1917] dark:text-[#eceae4]">
                      Ch {String(item.chapterPosition).padStart(2, '0')}: {item.chapterTitle}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/learn/${item.courseSlug}/${item.chapterSlug}`}>
                      Review &amp; retake quiz
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </Link>
                  </Button>
                </Card>
              ))}
            </div>
          </section>
        )}

        {/* Saved Bookmarks & Study Notes */}
        {savedItems.length > 0 && (
          <section className="cv-auto-section space-y-4">
            <div className="flex items-center gap-2">
              <Bookmark className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]" strokeWidth={1.5} />
              <h2 className="font-display text-2xl font-normal tracking-[-0.02em] text-[#1a1917] dark:text-[#eceae4]">
                Saved bookmarks &amp; study notes{' '}
                <span className="font-mono text-sm text-[#6f6a63] tabular-nums dark:text-[#848078]">
                  ({savedItems.length})
                </span>
              </h2>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {savedItems.slice(0, 8).map((item) => (
                <Card
                  key={item.id}
                  className="flex flex-col justify-between gap-3 p-5 transition-colors hover:border-black/25 dark:hover:border-white/25"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#1d4ed8] dark:text-[#60a5fa]">
                        {item.courseTitle}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {item.isBookmarked && <Badge variant="accent">Bookmarked</Badge>}
                        {item.contentMd.trim().length > 0 && (
                          <Badge variant="neutral">
                            <NotebookPen className="h-3 w-3" strokeWidth={1.5} />
                            Note
                          </Badge>
                        )}
                      </div>
                    </div>
                    <h3 className="text-sm font-semibold text-[#1a1917] dark:text-[#eceae4]">
                      Chapter {String(item.chapterPosition).padStart(2, '0')}:{' '}
                      {item.chapterTitle}
                    </h3>
                    {item.contentMd.trim().length > 0 && (
                      <p className="line-clamp-2 rounded-lg bg-[#f2efe9] px-3 py-2 font-mono text-xs text-[#57534e] dark:bg-[#101113] dark:text-[#a4a096]">
                        {item.contentMd.trim()}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-black/10 pt-3 dark:border-white/10">
                    <span className="text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                      Updated {formatDate(item.updatedAt)}
                    </span>
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/learn/${item.courseSlug}/${item.chapterSlug}`}>
                        Open chapter
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </Link>
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        )}

        {/* Verified Certificates */}
        <section className="cv-auto-section space-y-4">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]" strokeWidth={1.5} />
            <h2 className="font-display text-2xl font-normal tracking-[-0.02em] text-[#1a1917] dark:text-[#eceae4]">
              Verified certificates{' '}
              <span className="font-mono text-sm text-[#6f6a63] tabular-nums dark:text-[#848078]">
                ({earnedCertificates.length})
              </span>
            </h2>
          </div>

          {earnedCertificates.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-sm text-[#57534e] dark:text-[#a4a096]">
                Complete all chapters and pass creator review on all required hands-on labs in any
                enrolled course to claim your verifiable PDF &amp; LinkedIn completion certificate.
              </p>
            </Card>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2">
              {earnedCertificates.map((cert) => (
                <Card key={cert.id} className="flex flex-col justify-between overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="h-0.5 w-full bg-[#1d4ed8] dark:bg-[#60a5fa]"
                  />
                  <div className="space-y-3 p-5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="success">Verified credential</Badge>
                        <span className="font-mono text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                          {cert.certificateCode}
                        </span>
                      </div>
                      <h3 className="mt-3 text-base font-semibold text-[#1a1917] dark:text-[#eceae4]">
                        {cert.courseTitle}
                      </h3>
                      <p className="mt-1 font-mono text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                        {cert.completedChapters} chapters
                        {cert.completedLabs > 0
                          ? ` · ${cert.completedLabs} creator-verified lab(s)`
                          : ''}
                        {cert.averageQuizScore !== null
                          ? ` · Avg Quiz ${cert.averageQuizScore}%`
                          : ''}
                      </p>
                    </div>
                    <CertificateVisibilityToggle
                      certificateCode={cert.certificateCode}
                      initialIsPublic={cert.isPublic ?? true}
                    />
                  </div>

                  <div className="flex items-center gap-2 border-t border-black/10 bg-[#f2efe9]/50 px-5 py-3.5 dark:border-white/10 dark:bg-[#151618]/60">
                    <Button size="sm" variant="outline" asChild className="flex-1">
                      <Link href={`/certificates/${cert.certificateCode}`}>
                        Verify page
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </Link>
                    </Button>
                    <Button size="sm" asChild>
                      <a
                        href={`${getPublicApiUrl()}/api/certificates/${encodeURIComponent(cert.certificateCode)}/pdf`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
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
    </div>
  );
}
