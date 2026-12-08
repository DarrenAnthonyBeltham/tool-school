'use client';

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@tool-school/ui';
import {
  ArrowRight,
  BookOpen,
  CreditCard,
  Download,
  Loader2,
  Sparkles
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { PaymentSuccessModal } from '@/components/payment-success-modal';
import { getPublicApiUrl } from '@/lib/api-client';

interface OwnedCourse {
  enrollmentId: string;
  enrolledAt: string;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  category: string;
  level: string;
}

interface BillingOrder {
  id: string;
  orderType: string;
  courseId: string | null;
  courseTitle: string | null;
  courseSlug: string | null;
  amountIdr: number;
  platformFeeIdr: number;
  creatorNetIdr: number;
  status: string;
  provider: string;
  providerRef: string | null;
  createdAt: string;
  paidAt: string | null;
}

interface BillingOverview {
  subscription: {
    planTier: 'FREE' | 'PRO';
    aiProPriceIdr: number;
  };
  quota: {
    messagesUsed: number;
    monthlyMessageLimit: number;
    totalTokensUsed: number;
    resetsAt: string;
  };
  ownedCourses: OwnedCourse[];
  orders: BillingOrder[];
}

interface PendingCheckoutCourse {
  id: string;
  slug: string;
  title: string;
  priceIdr: number;
  chapterCount?: number;
}

function formatIdr(amount: number): string {
  if (amount <= 0) {
    return 'Free';
  }
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(amount);
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(new Date(iso));
}

export default function BillingPage() {
  const router = useRouter();
  const [overview, setOverview] = useState<BillingOverview | null>(null);
  const [pendingCourse, setPendingCourse] = useState<PendingCheckoutCourse | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const response = await fetch(`${getPublicApiUrl()}/api/billing/overview`, {
        credentials: 'include'
      });

      if (response.status === 401) {
        router.push('/login?next=/billing');
        return;
      }

      if (!response.ok) {
        setErrorMessage('Failed to load billing overview.');
        return;
      }

      const data = (await response.json()) as BillingOverview;
      setOverview(data);

      setPendingCourse((current) => {
        if (!current) return null;
        const alreadyOwned = data.ownedCourses.some(
          (owned) => owned.courseId === current.id || owned.courseSlug === current.slug
        );
        return alreadyOwned ? null : current;
      });
    } catch {
      setErrorMessage('Unable to connect to the billing service.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadOverview();

    const params = new URLSearchParams(window.location.search);
    const courseSlug = params.get('course') ?? params.get('courseSlug');

    if (!courseSlug) {
      return;
    }

    async function loadPendingCourse(slug: string) {
      try {
        const res = await fetch(`${getPublicApiUrl()}/api/courses/${slug}`, {
          credentials: 'include'
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          course?: PendingCheckoutCourse;
          chapters?: unknown[];
        } & Partial<PendingCheckoutCourse>;

        const resolved = data.course ?? (data.id ? (data as PendingCheckoutCourse) : null);
        if (resolved) {
          setPendingCourse({
            ...resolved,
            chapterCount: resolved.chapterCount ?? data.chapters?.length ?? 0
          });
        }
      } catch {
        void 0;
      }
    }

    void loadPendingCourse(courseSlug);
  }, [loadOverview]);

  async function startCheckout(payload: {
    orderType: 'COURSE_PURCHASE' | 'AI_PRO_SUBSCRIPTION';
    courseId?: string;
    courseSlug?: string;
  }) {
    setErrorMessage(null);
    setCheckoutBusy(true);

    try {
      const response = await fetch(`${getPublicApiUrl()}/api/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload)
      });

      const body = (await response.json().catch(() => ({}))) as {
        message?: string;
        error?: { message?: string };
        checkoutUrl?: string;
      };

      if (!response.ok) {
        setErrorMessage(body.error?.message ?? body.message ?? 'Checkout failed.');
        return;
      }

      if (body.checkoutUrl) {
        window.location.href = body.checkoutUrl;
      }
    } catch {
      setErrorMessage('Unable to start checkout.');
    } finally {
      setCheckoutBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-5xl items-center justify-center px-4">
        <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
      </div>
    );
  }

  const quotaPercent = overview
    ? Math.min(
        100,
        Math.round(
          (overview.quota.messagesUsed / Math.max(1, overview.quota.monthlyMessageLimit)) * 100
        )
      )
    : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <PaymentSuccessModal onSettled={loadOverview} />

      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Billing &amp; Customer Portal
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Manage your enrolled playbooks, Tool School AI Pro subscription, monthly AI quota, and PDF invoices.
        </p>
      </div>

      {errorMessage && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {errorMessage}
        </div>
      )}

      {pendingCourse && (
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 sm:flex-row sm:items-center dark:border-indigo-500/30 dark:bg-indigo-500/10">
          <div className="space-y-1">
            <span className="inline-block rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-xs font-medium text-indigo-700 dark:border-indigo-500/30 dark:bg-zinc-900 dark:text-indigo-300">
              Ready for Checkout
            </span>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
              {pendingCourse.title}
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              One-time lifetime access · {pendingCourse.chapterCount ?? 0} chapters · Course-scoped AI Tutor included
            </p>
          </div>

          <div className="flex items-center gap-4">
            <span className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
              {formatIdr(pendingCourse.priceIdr)}
            </span>
            <Button
              type="button"
              disabled={checkoutBusy}
              onClick={() =>
                void startCheckout({
                  orderType: 'COURSE_PURCHASE',
                  courseId: pendingCourse.id,
                  courseSlug: pendingCourse.slug
                })
              }
            >
              {checkoutBusy ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <CreditCard className="mr-2 h-4 w-4" />
              )}
              Proceed to Checkout
            </Button>
          </div>
        </div>
      )}

      {overview && (
        <>
          <div className="grid gap-5 md:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  Tool School AI Plan
                </CardTitle>
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  {overview.subscription.planTier}
                </span>
              </CardHeader>
              <CardContent className="space-y-4">
                <CardDescription>
                  {overview.subscription.planTier === 'PRO'
                    ? 'Active AI Pro tier with expanded monthly tutor quotas and unlimited Auto-Quizzes.'
                    : 'Upgrade to AI Pro for higher monthly AI Tutor quotas and unlimited Auto-Quizzes.'}
                </CardDescription>
                <div className="flex items-center justify-between">
                  <span className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                    {formatIdr(overview.subscription.aiProPriceIdr)}
                    <span className="text-xs font-normal text-zinc-500">/month</span>
                  </span>
                  {overview.subscription.planTier === 'PRO' ? (
                    <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      Active
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      disabled={checkoutBusy}
                      onClick={() =>
                        void startCheckout({ orderType: 'AI_PRO_SUBSCRIPTION' })
                      }
                    >
                      Upgrade to Pro
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-base">Monthly AI Quota</CardTitle>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Resets {formatDate(overview.quota.resetsAt)}
                </span>
              </CardHeader>
              <CardContent className="space-y-4">
                <CardDescription>
                  Messages and total tokens metered across all enrolled courses this billing cycle.
                </CardDescription>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                    <span>
                      {overview.quota.messagesUsed} / {overview.quota.monthlyMessageLimit} messages
                    </span>
                    <span>{overview.quota.totalTokensUsed.toLocaleString()} tokens</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-900">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${quotaPercent}%` }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                Owned Courses ({overview.ownedCourses.length})
              </h2>
              <Link
                href="/courses"
                className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Browse catalog
              </Link>
            </div>

            {overview.ownedCourses.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  You have not enrolled in any courses yet.
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {overview.ownedCourses.map((course) => (
                  <Card key={course.enrollmentId}>
                    <CardContent className="flex items-center justify-between gap-4 p-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                            {course.category}
                          </span>
                          <span className="text-[11px] text-zinc-500">
                            {course.level}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                          {course.courseTitle}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          Enrolled {formatDate(course.enrolledAt)}
                        </p>
                      </div>
                      <Link href={`/learn/${course.courseSlug}`}>
                        <Button size="sm" variant="outline">
                          <BookOpen className="mr-1.5 h-3.5 w-3.5" />
                          Open
                          <ArrowRight className="ml-1 h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
              Order History &amp; Invoices ({overview.orders.length})
            </h2>

            {overview.orders.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  No transactions yet.
                </CardContent>
              </Card>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-zinc-200 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Item</th>
                      <th className="px-4 py-3 font-medium">Date</th>
                      <th className="px-4 py-3 font-medium">Amount</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                    {overview.orders.map((order) => (
                      <tr key={order.id}>
                        <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                          {order.orderType === 'COURSE_PURCHASE'
                            ? (order.courseTitle ?? 'Course Purchase')
                            : 'Tool School AI Pro (Monthly)'}
                        </td>
                        <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">
                          {formatDate(order.paidAt ?? order.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-zinc-900 dark:text-zinc-100">
                          {formatIdr(order.amountIdr)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                              order.status === 'PAID'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                            }`}
                          >
                            {order.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {order.status === 'PAID' && (
                            <a
                              href={`${getPublicApiUrl()}/api/billing/orders/${order.id}/invoice`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                            >
                              <Download className="h-3.5 w-3.5" />
                              PDF
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}