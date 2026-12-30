'use client';

import {
  COURSE_CATEGORIES,
  COURSE_LEVELS,
  courseLevelSchema,
  type CourseLevel
} from '@tool-school/shared';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea
} from '@tool-school/ui';
import { BarChart3, Clock, ExternalLink, Plus, Users, Wallet, Wrench } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import type { StudioAnalyticsResponse, StudioCourseRecord } from '@/lib/api-types';
import { formatCourseLevel, formatDate, formatIdr } from '@/lib/format';
import { CreatorPayoutRequestCard } from './creator-payout-request-card';

interface PendingLabRow {
  id: string;
  labTitle: string;
  courseId: string;
  courseTitle: string;
  studentName: string;
  repoUrl: string;
  submittedAt: string;
  hoursElapsed: number;
  isOverdue: boolean;
}

interface PayoutLedgerRow {
  id: string;
  orderId: string;
  courseTitle: string | null;
  grossIdr: number;
  platformFeeIdr: number;
  netIdr: number;
  orderStatus: string;
  promoCode: string | null;
  createdAt: string;
}

export function StudioDashboardClient({
  initialCourses,
  initialPendingLabs = [],
  initialPayouts = [],
  analytics
}: {
  initialCourses: StudioCourseRecord[];
  initialPendingLabs?: PendingLabRow[];
  initialPayouts?: PayoutLedgerRow[];
  analytics: StudioAnalyticsResponse;
}) {
  const router = useRouter();
  const [courses, setCourses] = useState(initialCourses);
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [summary, setSummary] = useState('');
  const [category, setCategory] = useState('');
  const [level, setLevel] = useState<CourseLevel>('INTERMEDIATE');
  const [priceIdr, setPriceIdr] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const pendingLabs = initialPendingLabs;
  const payouts = initialPayouts;

  function deriveSlug(value: string): string {
    return value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  async function handleCreateCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (!category) {
      setErrorMessage('Please select a course category.');
      return;
    }

    const parsedPrice = Number(priceIdr);
    if (priceIdr.trim() === '' || !Number.isInteger(parsedPrice) || parsedPrice < 0) {
      setErrorMessage('Please enter a valid non-negative price in IDR.');
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await apiClientFetch<{ course: StudioCourseRecord }>(
        '/api/studio/courses',
        {
          method: 'POST',
          body: JSON.stringify({
            title,
            slug,
            summary,
            category,
            level,
            priceIdr: parsedPrice
          })
        }
      );

      setCourses((prev) => [response.course, ...prev]);
      setIsOpen(false);
      router.push(`/studio/courses/${response.course.slug}`);
      router.refresh();
    } catch (error) {
      if (error instanceof ClientApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Failed to create course.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-normal tracking-[-0.025em] text-[#1a1917] dark:text-[#eceae4]">
            Creator studio
          </h1>
          <p className="mt-1 text-sm text-[#57534e] dark:text-[#a4a096]">
            Author Markdown playbooks, upload PDFs directly to object storage, and monitor RAG indexing.
          </p>
        </div>

        <Dialog open={isOpen} onOpenChange={setIsOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4" />
              New Course
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create a new course</DialogTitle>
              <DialogDescription>
                Courses start in DRAFT status until you add chapters and publish.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={(event) => void handleCreateCourse(event)} className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-1">
          <label htmlFor="studio-course-title" className="text-xs font-medium">Title</label>
          <Input
            id="studio-course-title"
            required
            minLength={5}
            value={title}
            onChange={(event) => {
              const nextTitle = event.target.value;
              setTitle(nextTitle);
              setSlug(deriveSlug(nextTitle));
            }}
            placeholder="Distributed Systems with Redis & BullMQ"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="studio-course-slug" className="text-xs font-medium">URL Slug</label>
          <Input
            id="studio-course-slug"
            required
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            className="font-mono text-xs"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="studio-course-summary" className="text-xs font-medium">Summary</label>
          <Textarea
            id="studio-course-summary"
            required
            minLength={20}
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            placeholder="Describe the concrete engineering skills covered in this playbook..."
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="studio-course-category" className="text-xs font-medium">Category</label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id="studio-course-category" aria-label="Course category">
                <SelectValue placeholder="Select category" />
              </SelectTrigger>
              <SelectContent>
                {COURSE_CATEGORIES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="studio-course-level" className="text-xs font-medium">Difficulty</label>
            <Select
              value={level}
              onValueChange={(value) => {
                const parsed = courseLevelSchema.safeParse(value);
                if (parsed.success) {
                  setLevel(parsed.data);
                }
              }}
            >
              <SelectTrigger id="studio-course-level" aria-label="Course difficulty">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COURSE_LEVELS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {formatCourseLevel(item)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="studio-course-price" className="text-xs font-medium">Price (IDR)</label>
          <Input
            id="studio-course-price"
            type="number"
            min={0}
            required
            value={priceIdr}
            onChange={(event) => setPriceIdr(event.target.value)}
            placeholder="Enter price in IDR (0 for free)"
            className="font-mono"
          />
        </div>

              {errorMessage && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                  {errorMessage}
                </p>
              )}

              <Button type="submit" disabled={isSubmitting} className="mt-1">
                {isSubmitting ? 'Creating...' : 'Create Course Draft'}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Gross Sales</span>
              <BarChart3 className="h-4 w-4 text-zinc-400" />
            </CardDescription>
            <CardTitle className="font-mono text-xl">
              {formatIdr(analytics.summary.grossSalesIdr)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Net Earnings (90%)</span>
              <Wallet className="h-4 w-4 text-emerald-500" />
            </CardDescription>
            <CardTitle className="font-mono text-xl text-emerald-700 dark:text-emerald-400">
              {formatIdr(analytics.summary.netEarningsIdr)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between">
              <span>Active Enrollments</span>
              <Users className="h-4 w-4 text-indigo-500" />
            </CardDescription>
            <CardTitle className="font-mono text-xl">
              {analytics.summary.activeEnrollments}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Published Courses</CardDescription>
            <CardTitle className="font-mono text-xl">
              {analytics.summary.publishedCourses}
            </CardTitle>
          </CardHeader>
        </Card>
      </section>

      {analytics.qualityScorecard && (
        <section className="rounded-xl border border-black/10 bg-[#fdfcf9] p-5 dark:border-white/10 dark:bg-[#1b1d20]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#1a1917] dark:text-[#eceae4]">
                Creator quality scorecard
              </h2>
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">
                Hands-on lab verification turnaround (48h SLA target) and review pass rate.
              </p>
            </div>
            {analytics.qualityScorecard.overdueSubmissionsCount > 0 && (
              <Badge variant="danger">
                {analytics.qualityScorecard.overdueSubmissionsCount} overdue (&gt;48h SLA)
              </Badge>
            )}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-[#f2efe9] p-3 dark:bg-[#101113]">
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">Lab pass rate</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                {analytics.qualityScorecard.passRatePercent !== null
                  ? `${analytics.qualityScorecard.passRatePercent}%`
                  : '—'}
              </p>
            </div>
            <div className="rounded-lg bg-[#f2efe9] p-3 dark:bg-[#101113]">
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">Avg review latency</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                {analytics.qualityScorecard.avgReviewLatencyHours !== null
                  ? `${analytics.qualityScorecard.avgReviewLatencyHours}h`
                  : '—'}
              </p>
            </div>
            <div className="rounded-lg bg-[#f2efe9] p-3 dark:bg-[#101113]">
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">Pending review</p>
              <p className="mt-1 font-mono text-lg font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                {analytics.qualityScorecard.pendingReviewCount}
              </p>
            </div>
            <div className="rounded-lg bg-[#f2efe9] p-3 dark:bg-[#101113]">
              <p className="text-xs text-[#6f6a63] dark:text-[#848078]">Total reviewed</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#15803d] tabular-nums dark:text-[#4ade80]">
                {analytics.qualityScorecard.totalReviewedSubmissions}
              </p>
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="mb-3 text-base font-semibold text-zinc-900 dark:text-zinc-50">
            Your Courses
          </h2>
          {courses.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                You have not created any courses yet. Click &quot;New Course&quot; to start drafting.
              </p>
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              {courses.map((course) => (
                <Card key={course.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            course.status === 'PUBLISHED'
                              ? 'success'
                              : course.status === 'ARCHIVED'
                                ? 'danger'
                                : 'neutral'
                          }
                        >
                          {course.status}
                        </Badge>
                        <Badge variant="accent">{formatCourseLevel(course.level)}</Badge>
                        <span className="font-mono text-xs text-zinc-500">
                          {formatIdr(course.priceIdr)}
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-semibold text-zinc-900 dark:text-zinc-50">
                        {course.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-sm text-zinc-500 dark:text-zinc-400">
                        {course.summary}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-3 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                        <span>/{course.slug}</span>
                        {course.chapterCount !== undefined && (
                          <span>· {course.chapterCount} chapters</span>
                        )}
                        {course.labCount !== undefined && course.labCount > 0 && (
                          <span>· {course.labCount} labs</span>
                        )}
                        {course.activeEnrollments !== undefined && (
                          <span>· {course.activeEnrollments} enrolled</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {course.status === 'PUBLISHED' && (
                        <Button variant="outline" size="sm" asChild>
                          <Link href={`/courses/${course.slug}`}>Public page</Link>
                        </Button>
                      )}
                      <Button size="sm" asChild>
                        <Link href={`/studio/courses/${course.slug}`}>Open editor</Link>
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>

        <div>
          <h2 className="mb-3 text-base font-semibold text-zinc-900 dark:text-zinc-50">
            Most-Asked AI Tutor Chapters
          </h2>
          <Card>
            <CardContent className="pt-5">
              {analytics.topAskedChapters.length === 0 ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  Student AI Tutor questions will appear here once learners engage with your chapters.
                </p>
              ) : (
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {analytics.topAskedChapters.map((item) => (
                    <li
                      key={item.chapterId}
                      className="flex items-center justify-between py-3 first:pt-0 last:pb-0"
                    >
                      <div>
                        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          {item.chapterTitle}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {item.courseTitle}
                        </p>
                      </div>
                      <Badge variant="accent">{item.questionCount} asks</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-900 dark:text-zinc-50">
            <Wrench className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Pending Hands-On Lab Reviews ({pendingLabs.length})
          </h2>
          <span className="text-xs text-zinc-500">48-hour creator review SLA</span>
        </div>

        <Card className="overflow-hidden">
          {pendingLabs.length === 0 ? (
            <div className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
              All hands-on lab submissions across your courses are reviewed.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {pendingLabs.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={item.isOverdue ? 'danger' : 'warning'}>
                        <Clock className="h-3 w-3" />
                        {item.hoursElapsed}h waiting{item.isOverdue ? ' · SLA overdue' : ''}
                      </Badge>
                      <span className="text-xs text-zinc-500">{item.courseTitle}</span>
                    </div>
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {item.labTitle} — {item.studentName}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" asChild>
                      <a href={item.repoUrl} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" />
                        Repo
                      </a>
                    </Button>
                    <Button size="sm" asChild>
                      <Link href={`/studio/courses/${item.courseId}`}>Review in Course</Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </section>

      <section className="space-y-3">
        <CreatorPayoutRequestCard />
      </section>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-[#1a1917] dark:text-[#eceae4]">
          <Wallet className="h-4 w-4 text-[#15803d] dark:text-[#4ade80]" strokeWidth={1.5} />
          Creator payout ledger ({payouts.length})
        </h2>
        <Card className="overflow-hidden">
          {payouts.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#57534e] dark:text-[#a4a096]">
              Settled course sales and creator revenue share entries will appear here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm tabular-nums">
                <thead className="border-b border-black/10 bg-[#f2efe9] text-xs font-medium text-[#6f6a63] dark:border-white/10 dark:bg-[#101113] dark:text-[#848078]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Course</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Gross</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Platform fee</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Creator net</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Status</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10 dark:divide-white/10">
                  {payouts.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-3 font-medium text-[#1a1917] dark:text-[#eceae4]">
                        {row.courseTitle ?? 'Course sale'}
                        {row.promoCode && (
                          <span className="ml-2 font-mono text-xs text-[#1d4ed8] dark:text-[#60a5fa]">
                            ({row.promoCode})
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#57534e] dark:text-[#a4a096]">
                        {formatIdr(row.grossIdr)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
                        -{formatIdr(row.platformFeeIdr)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-[#15803d] dark:text-[#4ade80]">
                        {formatIdr(row.netIdr)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge variant={row.orderStatus === 'PAID' ? 'success' : 'neutral'}>
                          {row.orderStatus}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
                        {formatDate(row.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>
    </div>
  );
}