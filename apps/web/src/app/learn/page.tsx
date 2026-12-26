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
import { AmbientAurora, MotionReveal, SpotlightCard } from '@/components/motion-primitives';
import { ReferralShareCard } from '@/components/referral-share-card';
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
  const firstName = user.name.trim().split(/\s+/)[0] || user.name;

  return (
    <div className="flex flex-col">
      {/* Learning Hub Hero Header */}
      <section className="relative overflow-hidden border-b border-zinc-200/80 bg-hero-atmosphere dark:border-zinc-800/80">
        <AmbientAurora variant="compact" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-grid-subtle [mask-image:linear-gradient(to_bottom,white,transparent_95%)]"
        />
        <div className="animate-hero-enter relative mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Learning Workspace
              </p>
              <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-50">
                Welcome back, {firstName}
              </h1>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Continue your playbooks, revisit saved study notes, and track creator-verified labs.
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
              <Button size="sm" asChild>
                <Link href="/courses">Browse Catalog</Link>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-zinc-200/80 bg-white/85 px-4 py-3 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-900/75">
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                Enrolled Playbooks
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-zinc-900 dark:text-zinc-50">
                {ownedCourses.length}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200/80 bg-white/85 px-4 py-3 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-900/75">
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                Chapters Completed
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-indigo-600 dark:text-indigo-400">
                {totalChaptersCompleted}
                {totalChaptersEnrolled > 0 && (
                  <span className="text-xs font-normal text-zinc-400">
                    /{totalChaptersEnrolled}
                  </span>
                )}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200/80 bg-white/85 px-4 py-3 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-900/75">
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                Labs Verified
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {totalLabsPassed}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200/80 bg-white/85 px-4 py-3 backdrop-blur-xs dark:border-zinc-800/80 dark:bg-zinc-900/75">
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                Certificates
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-amber-600 dark:text-amber-400">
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
            <BookOpen className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              Enrolled Playbooks ({ownedCourses.length})
            </h2>
          </div>

          {ownedCourses.length === 0 ? (
            <Card className="p-12 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                <BookOpen className="h-5 w-5" />
              </div>
              <p className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
                No enrolled courses yet
              </p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500 dark:text-zinc-400">
                Start with our free hands-on starter lab or unlock a full technical playbook.
              </p>
              <Button className="mt-5" asChild>
                <Link href="/courses">
                  Explore Courses
                  <ArrowRight className="h-4 w-4" />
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
                  ? 'Review Course'
                  : chaptersDone && !labsDone && totalLabs > 0
                    ? 'Open Labs'
                    : completedChapters > 0
                      ? 'Resume'
                      : 'Start';

                return (
                  <MotionReveal key={course.enrollmentId} delayMs={Math.min(idx * 70, 320)} className="h-full">
                    <SpotlightCard className="h-full overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-2xs transition-all duration-300 hover:-translate-y-1 hover:border-indigo-300/70 hover:shadow-lg dark:border-zinc-800/90 dark:bg-zinc-900/85 dark:hover:border-indigo-500/40">
                      <div className="flex h-full flex-col justify-between">
                    <div>
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 bg-gradient-to-br px-5 py-3 dark:border-zinc-800/80 ${theme.bannerGradient}`}
                      >
                        <span className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                          {course.category}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Badge variant="neutral">{formatCourseLevel(course.level)}</Badge>
                          {course.certificateCode && (
                            <Badge variant="success">
                              <Award className="h-3 w-3" />
                              Certified
                            </Badge>
                          )}
                        </div>
                      </div>

                      <div className="space-y-3.5 p-5">
                        <h3 className="text-base font-semibold leading-snug text-zinc-900 dark:text-zinc-50">
                          {course.courseTitle}
                        </h3>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs text-zinc-500">
                            <span>
                              {completedChapters}/{totalChapters} chapters
                            </span>
                            <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                              {percent}%
                            </span>
                          </div>
                          <Progress value={percent} />
                        </div>

                        {totalLabs > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            {labsDone ? (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {passedLabs}/{totalLabs} labs creator-verified
                              </span>
                            ) : revisionLabs > 0 ? (
                              <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
                                <Wrench className="h-3.5 w-3.5" />
                                {revisionLabs} lab revision requested
                              </span>
                            ) : pendingLabs > 0 ? (
                              <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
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
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-zinc-100 bg-zinc-50/50 px-5 py-3.5 dark:border-zinc-800/80 dark:bg-zinc-950/40">
                      {course.certificateCode ? (
                        <Link
                          href={`/certificates/${course.certificateCode}`}
                          className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          View Certificate
                        </Link>
                      ) : chaptersDone && labsDone ? (
                        <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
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
                    </div>
                  </SpotlightCard>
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
                <Clock className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                <h2 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                  Adaptive Review Queue ({reviewQueue.length})
                </h2>
              </div>
              <Badge variant="warning">Spaced Repetition</Badge>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {reviewQueue.map((item) => (
                <Card
                  key={`${item.courseSlug}:${item.chapterId}`}
                  className="flex flex-col justify-between gap-3 p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium text-indigo-600 dark:text-indigo-400">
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
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Ch {String(item.chapterPosition).padStart(2, '0')}: {item.chapterTitle}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/learn/${item.courseSlug}/${item.chapterSlug}`}>
                      Review &amp; Retake Quiz
                      <ArrowRight className="h-3.5 w-3.5" />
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
              <Bookmark className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                Saved Bookmarks &amp; Study Notes ({savedItems.length})
              </h2>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {savedItems.slice(0, 8).map((item) => (
                <Card
                  key={item.id}
                  className="flex flex-col justify-between gap-3 p-5 transition-all hover:border-indigo-300/70 hover:shadow-sm dark:hover:border-indigo-500/40"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        {item.courseTitle}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {item.isBookmarked && <Badge variant="accent">Bookmarked</Badge>}
                        {item.contentMd.trim().length > 0 && (
                          <Badge variant="neutral">
                            <NotebookPen className="h-3 w-3" />
                            Note
                          </Badge>
                        )}
                      </div>
                    </div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                      Chapter {String(item.chapterPosition).padStart(2, '0')}:{' '}
                      {item.chapterTitle}
                    </h3>
                    {item.contentMd.trim().length > 0 && (
                      <p className="line-clamp-2 rounded-lg bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-600 dark:bg-zinc-950 dark:text-zinc-400">
                        {item.contentMd.trim()}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-zinc-100 pt-3 dark:border-zinc-800">
                    <span className="text-[11px] text-zinc-400">
                      Updated {formatDate(item.updatedAt)}
                    </span>
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/learn/${item.courseSlug}/${item.chapterSlug}`}>
                        Open Chapter
                        <ArrowRight className="h-3.5 w-3.5" />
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
            <Award className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              Verified Certificates ({earnedCertificates.length})
            </h2>
          </div>

          {earnedCertificates.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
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
                    className="h-1 w-full bg-gradient-to-r from-emerald-500 via-indigo-500 to-violet-500"
                  />
                  <div className="space-y-3 p-5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="success">Verified Credential</Badge>
                        <span className="font-mono text-xs text-zinc-500">
                          {cert.certificateCode}
                        </span>
                      </div>
                      <h3 className="mt-3 text-base font-semibold text-zinc-900 dark:text-zinc-50">
                        {cert.courseTitle}
                      </h3>
                      <p className="mt-1 font-mono text-xs text-zinc-500 dark:text-zinc-400">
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

                  <div className="flex items-center gap-2 border-t border-zinc-100 bg-zinc-50/50 px-5 py-3.5 dark:border-zinc-800/80 dark:bg-zinc-950/40">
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
    </div>
  );
}
