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
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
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
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Billing & Customer Portal
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Manage your enrolled playbooks, Tool School AI plan, monthly AI quota, and PDF invoices.
        </p>
      </div>

      {checkoutNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          {checkoutNotice}
        </div>
      )}

      {sandboxOrderId && !checkoutNotice && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
          Sandbox order <span className="font-mono font-medium">{sandboxOrderId}</span> is awaiting signed webhook confirmation.
        </div>
      )}

      {errorMessage && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {errorMessage}
        </div>
      )}

      {checkoutCourse && !checkoutCourse.isEnrolled && (
        <Card className="border-indigo-200 bg-indigo-50/40 dark:border-indigo-500/30 dark:bg-indigo-500/5">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <Badge variant="accent">Ready for Checkout</Badge>
                <CardTitle className="mt-2 text-lg">
                  {checkoutCourse.course.title}
                </CardTitle>
                <CardDescription className="mt-1">
                  One-time lifetime access · {checkoutCourse.syllabus.length} chapters · Course-scoped AI Tutor included
                </CardDescription>
              </div>
              <div className="flex flex-col items-end gap-3">
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    {appliedPromo && (
                      <p className="font-mono text-xs text-zinc-400 line-through">
                        {formatIdr(checkoutCourse.course.priceIdr)}
                      </p>
                    )}
                    <span className="font-mono text-xl font-bold text-zinc-900 dark:text-zinc-50">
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
                    <CreditCard className="h-4 w-4" />
                    {isCheckingOut ? 'Creating Order...' : 'Proceed to Checkout'}
                  </Button>
                </div>

                {checkoutCourse.course.priceIdr > 0 && (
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
                      onClick={() => void handleValidatePromo()}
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
          </CardHeader>
        </Card>
      )}

      <section className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                Tool School AI · {activePlan.name}
              </CardTitle>
              <Badge variant={activeTier === 'FREE' ? 'neutral' : 'success'}>
                {activeTier}
              </Badge>
            </div>
            <CardDescription>{activePlan.tagline}</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-4">
            <div>
              <p className="font-mono text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                {activePrice === 0 ? 'Free' : formatIdr(activePrice)}
                {activePrice > 0 && (
                  <span className="font-sans text-xs font-normal text-zinc-500">
                    {activeCycle === 'ANNUAL' ? ' / year' : ' / month'}
                  </span>
                )}
              </p>
              {activeTier !== 'FREE' && overview.subscription.planExpiresAt && (
                <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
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
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {activeTier === 'FREE' ? 'Upgrade Plan' : 'Manage Plan'}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Monthly AI Quota</CardTitle>
              <span className="font-mono text-xs text-zinc-500">
                Resets {resetDateFormatted}
              </span>
            </div>
            <CardDescription>
              Messages and total tokens metered across all enrolled courses this billing cycle.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
                {overview.quota.messagesUsed} / {overview.quota.monthlyMessageLimit} messages
              </span>
              <span className="font-mono text-zinc-500">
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
        <h2 className="mb-3 text-base font-semibold text-zinc-900 dark:text-zinc-50">
          Transaction History & Invoices
        </h2>
        <Card className="overflow-hidden">
          {overview.orders.length === 0 ? (
            <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
              No transactions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Item</th>
                    <th className="px-4 py-3 font-medium">Provider</th>
                    <th className="px-4 py-3 font-medium">Amount</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 text-right font-medium">Invoice</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {overview.orders.map((order) => (
                    <tr key={order.id}>
                      <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                        {order.orderType === 'COURSE_PURCHASE'
                          ? (order.courseTitle ?? 'Course Purchase')
                          : formatSubscriptionOrderLabel(
                              order.orderType,
                              order.targetPlanTier,
                              order.billingCycle
                            )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-zinc-500">
                        {order.provider}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        {formatIdr(order.amountIdr)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={getOrderStatusVariant(order.status)}>
                          {order.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-zinc-500">
                        {new Intl.DateTimeFormat('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        }).format(new Date(order.paidAt ?? order.createdAt))}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {order.status === 'PAID' ? (
                          <Button variant="outline" size="sm" asChild>
                            <a
                              href={`${getPublicApiUrl()}/api/billing/orders/${order.id}/invoice`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <Download className="h-3.5 w-3.5" />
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
                              <RefreshCw className="h-3 w-3" />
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
                          <span className="text-xs text-zinc-400">—</span>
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
