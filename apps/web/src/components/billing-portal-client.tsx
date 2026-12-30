'use client';

import {
  buildPlanCatalog,
  formatSubscriptionOrderLabel,
  getPlanDefinition,
  type OrderStatus
} from '@tool-school/shared';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Progress
} from '@tool-school/ui';
import {
  ArrowRight,
  BookOpen,
  CreditCard,
  Download,
  Layers,
  RefreshCw,
  SlidersHorizontal,
  Tag,
  X
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiClientFetch, ClientApiError, getPublicApiUrl } from '@/lib/api-client';
import type {
  BillingOverviewResponse,
  CheckoutResponse,
  CourseDetailResponse
} from '@/lib/api-types';
import { formatCourseLevel, formatIdr } from '@/lib/format';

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

const ReferralShareCard = dynamic(
  () =>
    import('@/components/referral-share-card').then((mod) => ({
      default: mod.ReferralShareCard
    })),
  { ssr: false }
);

function getOrderStatusVariant(
  status: OrderStatus
): 'success' | 'warning' | 'danger' | 'neutral' {
  switch (status) {
    case 'PAID':
      return 'success';
    case 'PENDING':
      return 'warning';
    case 'FAILED':
    case 'EXPIRED':
      return 'danger';
    case 'REFUNDED':
      return 'neutral';
  }
}

export function BillingPortalClient({
  overview,
  checkoutCourse,
  sandboxOrderId
}: {
  overview: BillingOverviewResponse;
  checkoutCourse: CourseDetailResponse | null;
  sandboxOrderId?: string;
}) {
  const router = useRouter();
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [managePlanOpen, setManagePlanOpen] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discountIdr: number;
    finalAmountIdr: number;
  } | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const activeTier = overview.subscription.planTier;
  const activeCycle = overview.subscription.billingCycle ?? 'MONTHLY';
  const activePlan =
    overview.subscription.activePlan ?? getPlanDefinition(activeTier);
  const availablePlans = overview.subscription.plans ?? buildPlanCatalog();
  const activePrice =
    activeTier === 'FREE'
      ? 0
      : activeCycle === 'ANNUAL'
        ? activePlan.annualPriceIdr
        : activePlan.monthlyPriceIdr;

  const quotaPercent =
    overview.quota.monthlyMessageLimit === 0
      ? 0
      : Math.min(
          100,
          Math.round(
            (overview.quota.messagesUsed / overview.quota.monthlyMessageLimit) * 100
          )
        );

  const resetDateFormatted = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(new Date(overview.quota.resetsAt));

  async function handleValidatePromo() {
    if (!checkoutCourse || promoInput.trim().length < 3) {
      return;
    }
    setPromoLoading(true);
    setErrorMessage(null);
    try {
      const response = await apiClientFetch<{
        promo: { code: string; discountIdr: number; finalAmountIdr: number };
      }>('/api/checkout/validate-promo', {
        method: 'POST',
        body: JSON.stringify({
          code: promoInput.trim(),
          orderType: 'COURSE_PURCHASE',
          courseId: checkoutCourse.course.id
        })
      });
      setAppliedPromo(response.promo);
    } catch (error) {
      setAppliedPromo(null);
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to validate promo code.'
      );
    } finally {
      setPromoLoading(false);
    }
  }

  async function handleRetryPendingOrder(orderId: string) {
    setBusyOrderId(orderId);
    setErrorMessage(null);
    try {
      const response = await apiClientFetch<{ checkoutUrl: string }>(
        `/api/billing/orders/${orderId}/retry`,
        { method: 'POST' }
      );
      if (response.checkoutUrl) {
        window.location.assign(response.checkoutUrl);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to resume payment.'
      );
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleCancelPendingOrder(orderId: string) {
    setBusyOrderId(orderId);
    setErrorMessage(null);
    try {
      await apiClientFetch(`/api/billing/orders/${orderId}`, { method: 'DELETE' });
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to cancel pending order.'
      );
    } finally {
      setBusyOrderId(null);
    }
  }

  async function initiateCheckout(payload: {
    orderType: 'COURSE_PURCHASE' | 'AI_PRO_SUBSCRIPTION' | 'AI_MAX_SUBSCRIPTION';
    courseId?: string;
    promoCode?: string;
  }) {
    setIsCheckingOut(true);
    setErrorMessage(null);
    setCheckoutNotice(null);

    try {
      const response = await apiClientFetch<CheckoutResponse>('/api/checkout', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      if (response.checkoutUrl) {
        window.location.assign(response.checkoutUrl);
        return;
      }

      setCheckoutNotice(
        `Created PENDING sandbox order ${response.order.id} (${formatIdr(response.order.amountIdr)}).`
      );
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Checkout initiation failed.'
      );
    } finally {
      setIsCheckingOut(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <PaymentSuccessModal onSettled={() => router.refresh()} />

      {managePlanOpen && (
        <ManagePlanDialog
          open={managePlanOpen}
          onOpenChange={setManagePlanOpen}
          currentTier={activeTier}
          currentBillingCycle={activeCycle}
          planExpiresAt={overview.subscription.planExpiresAt ?? null}
          plans={availablePlans}
          onUpdated={() => router.refresh()}
        />
      )}

      <div>
        <h1 className="font-display text-3xl font-normal tracking-[-0.025em] text-[#1a1917] dark:text-[#eceae4]">
          Billing &amp; customer portal
        </h1>
        <p className="mt-1 text-sm text-[#57534e] dark:text-[#a4a096]">
          Manage your enrolled playbooks, Tool School AI plan, monthly AI quota, and PDF invoices.
        </p>
      </div>

      {checkoutNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          {checkoutNotice}
        </div>
      )}

      {sandboxOrderId && !checkoutNotice && (
        <div className="rounded-xl border border-[#1d4ed8]/25 bg-[#1d4ed8]/[0.06] px-4 py-3 text-xs text-[#1d4ed8] dark:border-[#60a5fa]/30 dark:bg-[#60a5fa]/10 dark:text-[#93c5fd]">
          Sandbox order <span className="font-mono font-medium">{sandboxOrderId}</span> is awaiting signed webhook confirmation.
        </div>
      )}

      {errorMessage && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {errorMessage}
        </div>
      )}

      {checkoutCourse && !checkoutCourse.isEnrolled && (
        <Card className="border-[#1d4ed8]/30 bg-[#1d4ed8]/[0.03] dark:border-[#60a5fa]/30 dark:bg-[#60a5fa]/[0.05]">
          <CardHeader>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:flex-wrap sm:items-center">
              <div>
                <Badge variant="accent">Ready for checkout</Badge>
                <CardTitle className="mt-2 text-lg">
                  {checkoutCourse.course.title}
                </CardTitle>
                <CardDescription className="mt-1">
                  One-time lifetime access · {checkoutCourse.syllabus.length} chapters · Course-scoped AI tutor included
                </CardDescription>
              </div>
              <div className="flex w-full flex-col items-start gap-3 sm:w-auto sm:items-end">
                <div className="flex w-full flex-wrap items-center justify-between gap-3 sm:w-auto sm:justify-end">
                  <div className="text-left sm:text-right">
                    {appliedPromo && (
                      <p className="font-mono text-xs text-[#6f6a63] line-through tabular-nums dark:text-[#848078]">
                        {formatIdr(checkoutCourse.course.priceIdr)}
                      </p>
                    )}
                    <span className="font-mono text-xl font-semibold text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                      {formatIdr(appliedPromo ? appliedPromo.finalAmountIdr : checkoutCourse.course.priceIdr)}
                    </span>
                  </div>
                  <Button
                    disabled={isCheckingOut}
                    onClick={() =>
                      void initiateCheckout({
                        orderType: 'COURSE_PURCHASE',
                        courseId: checkoutCourse.course.id,
                        promoCode: appliedPromo?.code
                      })
                    }
                  >
                    <CreditCard className="h-4 w-4" strokeWidth={1.5} />
                    {isCheckingOut ? 'Creating order...' : 'Proceed to checkout'}
                  </Button>
                </div>

                {checkoutCourse.course.priceIdr > 0 && (
                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <Input
                      aria-label="Promo code"
                      value={promoInput}
                      onChange={(event) => setPromoInput(event.target.value.toUpperCase())}
                      placeholder="Promo code"
                      className="h-8 w-full flex-1 font-mono text-xs uppercase sm:w-36 sm:flex-none"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={promoLoading || promoInput.trim().length < 3}
                      onClick={() => void handleValidatePromo()}
                    >
                      <Tag className="h-3.5 w-3.5" strokeWidth={1.5} />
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
                          <X className="h-3 w-3" strokeWidth={1.5} />
                        </button>
                      </Badge>
                    )}
                  </div>
                )}
              </div>
            </div>
          </CardHeader>
        </Card>
      )}

      <section className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]" strokeWidth={1.5} />
                Tool School AI · {activePlan.name}
              </CardTitle>
              <Badge variant={activeTier === 'FREE' ? 'neutral' : 'success'}>
                {activeTier}
              </Badge>
            </div>
            <CardDescription>{activePlan.tagline}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-mono text-lg font-semibold text-[#1a1917] tabular-nums dark:text-[#eceae4]">
                {activePrice === 0 ? 'Free' : formatIdr(activePrice)}
                {activePrice > 0 && (
                  <span className="font-sans text-xs font-normal text-[#6f6a63] dark:text-[#848078]">
                    {activeCycle === 'ANNUAL' ? ' / year' : ' / month'}
                  </span>
                )}
              </p>
              {activeTier !== 'FREE' && overview.subscription.planExpiresAt && (
                <p className="mt-1 text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                  Expires{' '}
                  {new Intl.DateTimeFormat('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric'
                  }).format(new Date(overview.subscription.planExpiresAt))}{' '}
                  · manual renewal (no auto-charge)
                </p>
              )}
            </div>
            <Button
              type="button"
              size="sm"
              variant={activeTier === 'FREE' ? 'primary' : 'outline'}
              onClick={() => setManagePlanOpen(true)}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} />
              {activeTier === 'FREE' ? 'Upgrade plan' : 'Manage plan'}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Monthly AI quota</CardTitle>
              <span className="font-mono text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                Resets {resetDateFormatted}
              </span>
            </div>
            <CardDescription>
              Messages and total tokens metered across all enrolled courses this billing cycle.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="font-mono font-medium text-[#1a1917] dark:text-[#eceae4]">
                {overview.quota.messagesUsed} / {overview.quota.monthlyMessageLimit} messages
              </span>
              <span className="font-mono text-[#6f6a63] dark:text-[#848078]">
                {overview.quota.totalTokensUsed.toLocaleString()} tokens
              </span>
            </div>
            <Progress value={quotaPercent} />
          </CardContent>
        </Card>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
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
          <Card className="p-8 text-center">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              You have not enrolled in any playbooks yet.
            </p>
            <Button variant="outline" size="sm" className="mt-4" asChild>
              <Link href="/courses">Explore Courses</Link>
            </Button>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {overview.ownedCourses.map((course) => (
              <Card key={course.enrollmentId} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant="neutral">{course.category}</Badge>
                    <Badge variant="accent">{formatCourseLevel(course.level)}</Badge>
                  </div>
                  <h3 className="mt-3 text-base font-semibold text-zinc-900 dark:text-zinc-50">
                    {course.courseTitle}
                  </h3>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-zinc-100 pt-3 dark:border-zinc-800">
                  <span className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                    <BookOpen className="h-3.5 w-3.5" />
                    Active access
                  </span>
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/learn/${course.courseSlug}`}>
                      Open reader
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-base font-semibold text-[#1a1917] dark:text-[#eceae4]">
          Transaction history &amp; invoices
        </h2>
        <Card className="overflow-hidden">
          {overview.orders.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#57534e] dark:text-[#a4a096]">
              No transactions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm tabular-nums">
                <thead className="border-b border-black/10 bg-[#f2efe9] text-xs font-medium text-[#6f6a63] dark:border-white/10 dark:bg-[#101113] dark:text-[#848078]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Item</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Provider</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Amount</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Status</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Date</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right font-medium">Invoice</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10 dark:divide-white/10">
                  {overview.orders.map((order) => (
                    <tr key={order.id}>
                      <td className="px-4 py-3 font-medium text-[#1a1917] dark:text-[#eceae4]">
                        {order.orderType === 'COURSE_PURCHASE'
                          ? (order.courseTitle ?? 'Course purchase')
                          : formatSubscriptionOrderLabel(
                              order.orderType,
                              order.targetPlanTier,
                              order.billingCycle
                            )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
                        {order.provider}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium text-[#1a1917] dark:text-[#eceae4]">
                        {formatIdr(order.amountIdr)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge variant={getOrderStatusVariant(order.status)}>
                          {order.status}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
                        {new Intl.DateTimeFormat('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        }).format(new Date(order.paidAt ?? order.createdAt))}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        {order.status === 'PAID' ? (
                          <Button variant="outline" size="sm" asChild>
                            <a
                              href={`${getPublicApiUrl()}/api/billing/orders/${order.id}/invoice`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                              PDF
                            </a>
                          </Button>
                        ) : order.status === 'PENDING' ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              disabled={busyOrderId === order.id}
                              onClick={() => void handleRetryPendingOrder(order.id)}
                            >
                              <RefreshCw className="h-3 w-3" strokeWidth={1.5} />
                              Resume
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={busyOrderId === order.id}
                              onClick={() => void handleCancelPendingOrder(order.id)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#6f6a63] dark:text-[#848078]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>

      <div className="cv-auto-section space-y-6">
        <NotificationPreferencesCard />
        <ReferralShareCard />
      </div>
    </div>
  );
}
