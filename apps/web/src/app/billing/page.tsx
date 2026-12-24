'use client';

import {
  formatSubscriptionOrderLabel,
  type BillingCycle,
  type OrderType,
  type PlanDefinition,
  type PlanTier
} from '@tool-school/shared';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input
} from '@tool-school/ui';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CreditCard,
  Crown,
  Download,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Tag,
  X,
  Zap
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { getPublicApiUrl } from '@/lib/api-client';
import type { BillingOverviewResponse } from '@/lib/api-types';
import { formatIdr } from '@/lib/format';

const ManagePlanDialog = dynamic(
  () =>
    import('@/components/manage-plan-dialog').then((mod) => ({
      default: mod.ManagePlanDialog
    })),
  { ssr: false }
);

const NotificationPreferencesCard = dynamic(
  () =>
    import('@/components/notification-preferences-card').then((mod) => ({
      default: mod.NotificationPreferencesCard
    })),
  {
    ssr: false,
    loading: () => (
      <div className="h-44 animate-pulse rounded-2xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/50" />
    )
  }
);

const PaymentSuccessModal = dynamic(
  () =>
    import('@/components/payment-success-modal').then((mod) => ({
      default: mod.PaymentSuccessModal
    })),
  { ssr: false }
);

interface PendingCheckoutCourse {
  id: string;
  slug: string;
  title: string;
  priceIdr: number;
  chapterCount?: number;
}

const billingDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric'
});

function formatDate(iso: string): string {
  return billingDateFormatter.format(new Date(iso));
}

function getTierIcon(tier: PlanTier) {
  if (tier === 'MAX') {
    return Crown;
  }
  if (tier === 'PRO') {
    return Sparkles;
  }
  return Zap;
}

function getOrderDisplayTitle(order: {
  orderType: OrderType;
  courseTitle: string | null;
  targetPlanTier: PlanTier | null;
  billingCycle: BillingCycle | null;
}): string {
  if (order.orderType === 'COURSE_PURCHASE') {
    return order.courseTitle ?? 'Course Purchase';
  }
  return formatSubscriptionOrderLabel(
    order.orderType,
    order.targetPlanTier,
    order.billingCycle
  );
}

export default function BillingPage() {
  const router = useRouter();
  const [overview, setOverview] = useState<BillingOverviewResponse | null>(null);
  const [pendingCourse, setPendingCourse] = useState<PendingCheckoutCourse | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [managePlanOpen, setManagePlanOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discountIdr: number;
    finalAmountIdr: number;
  } | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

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

      const data = (await response.json()) as BillingOverviewResponse;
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
          syllabus?: unknown[];
          chapters?: unknown[];
        } & Partial<PendingCheckoutCourse>;

        const resolved = data.course ?? (data.id ? (data as PendingCheckoutCourse) : null);
        if (resolved) {
          setPendingCourse({
            ...resolved,
            chapterCount:
              resolved.chapterCount ?? data.syllabus?.length ?? data.chapters?.length ?? 0
          });
        }
      } catch {
        void 0;
      }
    }

    void loadPendingCourse(courseSlug);
  }, [loadOverview]);

  async function validatePendingCoursePromo() {
    if (!pendingCourse || promoInput.trim().length < 3) {
      return;
    }
    setPromoLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetch(`${getPublicApiUrl()}/api/checkout/validate-promo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          code: promoInput.trim(),
          orderType: 'COURSE_PURCHASE',
          courseId: pendingCourse.id
        })
      });
      const body = (await response.json().catch(() => ({}))) as {
        promo?: { code: string; discountIdr: number; finalAmountIdr: number };
        error?: { message?: string };
      };
      if (!response.ok || !body.promo) {
        setAppliedPromo(null);
        setErrorMessage(body.error?.message ?? 'Promo code is invalid.');
        return;
      }
      setAppliedPromo(body.promo);
    } catch {
      setErrorMessage('Unable to validate promo code.');
    } finally {
      setPromoLoading(false);
    }
  }

  async function retryPendingOrder(orderId: string) {
    setBusyOrderId(orderId);
    setErrorMessage(null);
    try {
      const response = await fetch(`${getPublicApiUrl()}/api/billing/orders/${orderId}/retry`, {
        method: 'POST',
        credentials: 'include'
      });
      const body = (await response.json().catch(() => ({}))) as {
        checkoutUrl?: string;
        error?: { message?: string };
      };
      if (!response.ok) {
        setErrorMessage(body.error?.message ?? 'Unable to resume payment.');
        return;
      }
      if (body.checkoutUrl) {
        window.location.assign(body.checkoutUrl);
      }
    } catch {
      setErrorMessage('Unable to resume payment.');
    } finally {
      setBusyOrderId(null);
    }
  }

  async function cancelPendingOrder(orderId: string) {
    setBusyOrderId(orderId);
    setErrorMessage(null);
    try {
      const response = await fetch(`${getPublicApiUrl()}/api/billing/orders/${orderId}`, {
        method: 'DELETE',
        credentials: 'include'
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        setErrorMessage(body.error?.message ?? 'Unable to cancel order.');
        return;
      }
      await loadOverview();
    } catch {
      setErrorMessage('Unable to cancel order.');
    } finally {
      setBusyOrderId(null);
    }
  }

  async function startCourseCheckout(course: PendingCheckoutCourse) {
    setErrorMessage(null);
    setCheckoutBusy(true);

    try {
      const response = await fetch(`${getPublicApiUrl()}/api/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          orderType: 'COURSE_PURCHASE',
          courseId: course.id,
          courseSlug: course.slug,
          promoCode: appliedPromo?.code
        })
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

  if (!overview) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center sm:px-6">
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Billing overview unavailable
          </h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            {errorMessage ?? 'Unable to load your live billing profile right now.'}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Button type="button" onClick={() => void loadOverview()}>
              Retry
            </Button>
            <Button variant="outline" asChild>
              <Link href="/courses">Browse Courses</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const activeTier: PlanTier = overview.subscription.planTier;
  const activeCycle: BillingCycle = overview.subscription.billingCycle;
  const availablePlans: PlanDefinition[] = overview.subscription.plans;
  const activePlan: PlanDefinition = overview.subscription.activePlan;
  const TierIcon = getTierIcon(activeTier);

  const activePrice =
    activeTier === 'FREE'
      ? 0
      : activeCycle === 'ANNUAL'
        ? activePlan.annualPriceIdr
        : activePlan.monthlyPriceIdr;

  const quotaPercent = Math.min(
    100,
    Math.round(
      (overview.quota.messagesUsed / Math.max(1, overview.quota.monthlyMessageLimit)) * 100
    )
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <PaymentSuccessModal onSettled={loadOverview} />

      {overview && managePlanOpen && (
        <ManagePlanDialog
          open={managePlanOpen}
          onOpenChange={setManagePlanOpen}
          currentTier={activeTier}
          currentBillingCycle={activeCycle}
          planExpiresAt={overview.subscription.planExpiresAt ?? null}
          plans={availablePlans}
          onUpdated={loadOverview}
        />
      )}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Billing &amp; Customer Portal
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Manage your enrolled playbooks, Tool School AI plan, monthly quotas, and downloadable PDF invoices.
          </p>
        </div>

        <Button variant="outline" size="sm" asChild>
          <Link href="/pricing">
            Compare AI Plans
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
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

          <div className="flex flex-col items-end gap-3">
            <div className="flex items-center gap-4">
              <div className="text-right">
                {appliedPromo && (
                  <p className="font-mono text-xs text-zinc-400 line-through">
                    {formatIdr(pendingCourse.priceIdr)}
                  </p>
                )}
                <span className="font-mono text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                  {formatIdr(appliedPromo ? appliedPromo.finalAmountIdr : pendingCourse.priceIdr)}
                </span>
              </div>
              <Button
                type="button"
                disabled={checkoutBusy}
                onClick={() => void startCourseCheckout(pendingCourse)}
              >
                {checkoutBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CreditCard className="h-4 w-4" />
                )}
                Proceed to Checkout
              </Button>
            </div>
            {pendingCourse.priceIdr > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={promoInput}
                  onChange={(event) => setPromoInput(event.target.value.toUpperCase())}
                  placeholder="Promo code"
                  className="h-8 w-36 font-mono text-xs uppercase"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={promoLoading || promoInput.trim().length < 3}
                  onClick={() => void validatePendingCoursePromo()}
                >
                  <Tag className="h-3.5 w-3.5" />
                  {promoLoading ? 'Checking...' : 'Apply'}
                </Button>
                {appliedPromo && (
                  <Badge variant="success">
                    {appliedPromo.code} (-{formatIdr(appliedPromo.discountIdr)})
                    <button
                      type="button"
                      aria-label="Remove promo code"
                      onClick={() => {
                        setAppliedPromo(null);
                        setPromoInput('');
                      }}
                      className="ml-1 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {overview && (
        <>
          <div className="grid gap-5 md:grid-cols-2">
            <Card
              className={
                activeTier === 'MAX'
                  ? 'border-indigo-300/70 dark:border-indigo-500/40'
                  : undefined
              }
            >
              <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <TierIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    Tool School AI · {activePlan.name}
                  </CardTitle>
                  <CardDescription className="mt-1">
                    {activePlan.tagline}
                  </CardDescription>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Badge variant={activeTier === 'FREE' ? 'neutral' : 'success'}>
                    {activeTier}
                  </Badge>
                  {activeTier !== 'FREE' && (
                    <Badge variant="accent">
                      {activeCycle === 'ANNUAL' ? 'Annual' : 'Monthly'}
                    </Badge>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  <span className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                    {activePlan.entitlements.ragTopK}x RAG chunks
                  </span>
                  <span className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                    {activePlan.entitlements.unlimitedQuizzes
                      ? 'Unlimited quizzes'
                      : `${activePlan.entitlements.monthlyQuizLimit} quizzes/mo`}
                  </span>
                  {activePlan.entitlements.chapterSummary && (
                    <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[11px] text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
                      Executive briefs
                    </span>
                  )}
                  {activePlan.entitlements.exportStudyNotes && (
                    <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[11px] text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
                      .md study export
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                  <div>
                    <span className="font-mono text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                      {activePrice === 0 ? 'Free' : formatIdr(activePrice)}
                    </span>
                    {activePrice > 0 && (
                      <span className="text-xs font-normal text-zinc-500">
                        {activeCycle === 'ANNUAL' ? ' / year' : ' / month'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={activeTier === 'FREE' ? 'primary' : 'outline'}
                      onClick={() => setManagePlanOpen(true)}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      {activeTier === 'FREE' ? 'Upgrade Plan' : 'Manage Plan'}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-base">Monthly AI Quota</CardTitle>
                <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  Resets {formatDate(overview.quota.resetsAt)}
                </span>
              </CardHeader>
              <CardContent className="space-y-4">
                <CardDescription>
                  Messages, Auto-Quizzes, Executive Briefs, and total tokens metered across all enrolled courses this cycle.
                </CardDescription>
                <div className="space-y-2">
                  <div className="flex items-center justify-between font-mono text-xs text-zinc-600 dark:text-zinc-400">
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

                <div className="grid grid-cols-2 gap-3 border-t border-zinc-100 pt-3 text-xs dark:border-zinc-800">
                  <div className="rounded-lg bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
                    <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                      Auto-Quizzes
                    </span>
                    <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {overview.quota.monthlyQuizLimit === null
                        ? `${overview.quota.quizzesUsed} · Unlimited`
                        : `${overview.quota.quizzesUsed} / ${overview.quota.monthlyQuizLimit}`}
                    </span>
                  </div>
                  <div className="rounded-lg bg-zinc-50 px-3 py-2 dark:bg-zinc-900">
                    <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                      Executive Briefs
                    </span>
                    <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {activePlan.entitlements.chapterSummary
                        ? `${overview.quota.summariesUsed} generated`
                        : 'Pro & Max'}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <NotificationPreferencesCard />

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
                          <BookOpen className="h-3.5 w-3.5" />
                          Open
                          <ArrowRight className="h-3.5 w-3.5" />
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
                          {getOrderDisplayTitle(order)}
                          {order.promoCode && (
                            <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                              {order.promoCode}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">
                          {formatDate(order.paidAt ?? order.createdAt)}
                        </td>
                        <td className="px-4 py-3 font-mono text-zinc-900 dark:text-zinc-100">
                          {formatIdr(order.amountIdr)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                              order.status === 'PAID'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                : order.status === 'PENDING'
                                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                                  : order.status === 'REFUNDED'
                                    ? 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                                    : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                            }`}
                          >
                            {order.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {order.status === 'PAID' ? (
                            <a
                              href={`${getPublicApiUrl()}/api/billing/orders/${order.id}/invoice`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                            >
                              <Download className="h-3.5 w-3.5" />
                              PDF
                            </a>
                          ) : order.status === 'PENDING' ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyOrderId === order.id}
                                onClick={() => void retryPendingOrder(order.id)}
                              >
                                <RefreshCw className="h-3 w-3" />
                                Resume
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={busyOrderId === order.id}
                                onClick={() => void cancelPendingOrder(order.id)}
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <span className="text-xs text-zinc-400">—</span>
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
