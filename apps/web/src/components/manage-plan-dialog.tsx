'use client';

import {
  formatSubscriptionOrderLabel,
  getOrderTypeForPlanTier,
  getPlanRank,
  type BillingCycle,
  type PlanDefinition,
  type PlanTier
} from '@tool-school/shared';
import { Badge, Button } from '@tool-school/ui';
import {
  ArrowUpRight,
  Check,
  Crown,
  Loader2,
  ShieldAlert,
  Sparkles,
  X,
  Zap
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { getPublicApiUrl } from '@/lib/api-client';
import type { SubscriptionChangeResponse } from '@/lib/api-types';
import { formatIdr } from '@/lib/format';

interface ManagePlanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentTier: PlanTier;
  currentBillingCycle: BillingCycle;
  planExpiresAt?: string | null;
  plans: PlanDefinition[];
  onUpdated: () => void | Promise<void>;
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

export function ManagePlanDialog({
  open,
  onOpenChange,
  currentTier,
  currentBillingCycle,
  planExpiresAt = null,
  plans,
  onUpdated
}: ManagePlanDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [selectedCycle, setSelectedCycle] = useState<BillingCycle>(currentBillingCycle);
  const [busyTier, setBusyTier] = useState<PlanTier | null>(null);
  const [confirmDowngrade, setConfirmDowngrade] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    setSelectedCycle(currentBillingCycle);
  }, [currentBillingCycle, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      setErrorMessage(null);
      setSuccessMessage(null);
      setConfirmDowngrade(false);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    const handleClose = () => {
      dialog.returnValue = '';
      onOpenChange(false);
    };

    const isOutside = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const handlePointerDown = (event: PointerEvent) => {
      pressedOutside = isOutside(event);
    };
    const handlePointerUp = (event: PointerEvent) => {
      if (
        !('closedBy' in HTMLDialogElement.prototype) &&
        pressedOutside &&
        isOutside(event)
      ) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, [onOpenChange]);

  const annualDiscountPercent =
    plans.find((plan) => plan.annualSavingsPercent > 0)?.annualSavingsPercent ?? 0;
  const freePlan = plans.find((plan) => plan.tier === 'FREE');
  const starterMessages = freePlan?.entitlements.monthlyMessageLimit ?? 20;
  const starterQuizzes = freePlan?.entitlements.monthlyQuizLimit ?? 3;

  const hasActiveCycleExpiry = Boolean(
    planExpiresAt && new Date(planExpiresAt).getTime() > Date.now()
  );
  const formattedExpiry = planExpiresAt
    ? new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      }).format(new Date(planExpiresAt))
    : null;

  async function applyPlanChange(targetTier: PlanTier, immediate = false) {
    setErrorMessage(null);
    setSuccessMessage(null);
    setBusyTier(targetTier);

    try {
      const response = await fetch(
        `${getPublicApiUrl()}/api/billing/subscription/change`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            targetPlanTier: targetTier,
            billingCycle: targetTier === 'FREE' ? 'MONTHLY' : selectedCycle,
            immediate
          })
        }
      );

      const body = (await response.json().catch(() => ({}))) as SubscriptionChangeResponse & {
        error?: { message?: string };
        message?: string;
      };

      if (!response.ok) {
        setErrorMessage(body.error?.message ?? body.message ?? 'Unable to update plan.');
        return;
      }

      if (body.mode === 'SCHEDULED_END_OF_CYCLE') {
        setConfirmDowngrade(false);
        const untilLabel = body.effectiveAt
          ? new Intl.DateTimeFormat('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric'
            }).format(new Date(body.effectiveAt))
          : formattedExpiry ?? 'the end of your billing cycle';
        setSuccessMessage(
          `Your plan will not auto-renew. You keep full ${currentTier} access until ${untilLabel}, then revert automatically to Starter (Free).`
        );
        await onUpdated();
        return;
      }

      if (body.mode === 'UPDATED') {
        setConfirmDowngrade(false);
        setSuccessMessage('Your account has been switched to the Starter (Free) plan immediately.');
        await onUpdated();
        return;
      }

      if (body.checkoutUrl) {
        window.location.href = body.checkoutUrl;
      }
    } catch {
      setErrorMessage('Unable to connect to the billing service.');
    } finally {
      setBusyTier(null);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto max-h-[90dvh] w-[min(94vw,58rem)] overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50"
    >
      <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-zinc-200 bg-white/95 px-6 py-5 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/95">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <h1 id={titleId} className="text-lg font-semibold tracking-tight">
              Manage Tool School AI Plan
            </h1>
          </div>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Upgrade for deeper RAG synthesis and interview drills, switch billing cycles, or downgrade to Starter anytime.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenChange(false)}
          aria-label="Close plan manager"
          className="cursor-pointer rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Billing cycle"
            className="inline-flex items-center rounded-xl border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <button
              type="button"
              onClick={() => setSelectedCycle('MONTHLY')}
              className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                selectedCycle === 'MONTHLY'
                  ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setSelectedCycle('ANNUAL')}
              className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                selectedCycle === 'ANNUAL'
                  ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <span>Annual</span>
              {annualDiscountPercent > 0 && (
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                  Save {annualDiscountPercent}%
                </span>
              )}
            </button>
          </div>

          <Link
            href="/pricing"
            onClick={() => onOpenChange(false)}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            View full feature matrix
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {errorMessage && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {errorMessage}
          </div>
        )}

        {successMessage && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            {successMessage}
          </div>
        )}

        {confirmDowngrade && (
          <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                <p className="font-semibold">Downgrade to Starter (Free)?</p>
                {hasActiveCycleExpiry && formattedExpiry ? (
                  <p className="mt-0.5">
                    Tool School plans never auto-charge. You can keep your paid {currentTier} benefits until <strong>{formattedExpiry}</strong> (automatic downgrade on expiry), or downgrade immediately and forfeit the remaining days with no proration.
                  </p>
                ) : (
                  <p className="mt-0.5">
                    <strong>Immediate downgrade warning:</strong> Switching to Starter removes paid AI benefits immediately with no proration. You keep lifetime access to all Owned Courses, while AI Tutor limits revert to {starterMessages} messages/month and {starterQuizzes} Auto-Quizzes/month.
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hasActiveCycleExpiry && formattedExpiry && (
                <Button
                  type="button"
                  size="sm"
                  disabled={busyTier !== null}
                  onClick={() => void applyPlanChange('FREE', false)}
                >
                  {busyTier === 'FREE' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    `Keep Access Until ${formattedExpiry}`
                  )}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={busyTier !== null}
                onClick={() => void applyPlanChange('FREE', true)}
              >
                {busyTier === 'FREE' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  'Downgrade Immediately (No Proration)'
                )}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                autoFocus
                disabled={busyTier !== null}
                onClick={() => setConfirmDowngrade(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((plan) => {
            const Icon = getTierIcon(plan.tier);
            const isSameTier = plan.tier === currentTier;
            const isExactCurrent =
              plan.tier === 'FREE'
                ? currentTier === 'FREE'
                : isSameTier && currentBillingCycle === selectedCycle;
            const isUpgrade = getPlanRank(plan.tier) > getPlanRank(currentTier);
            const isCycleSwitch = isSameTier && plan.tier !== 'FREE' && !isExactCurrent;
            const displayPrice =
              selectedCycle === 'ANNUAL' ? plan.annualPriceIdr : plan.monthlyPriceIdr;
            const effectiveMonthly =
              selectedCycle === 'ANNUAL' && plan.annualPriceIdr > 0
                ? Math.round(plan.annualPriceIdr / 12)
                : plan.monthlyPriceIdr;

            let actionLabel = plan.ctaLabel;
            if (isExactCurrent) {
              actionLabel = 'Current Active Plan';
            } else if (isCycleSwitch) {
              actionLabel =
                selectedCycle === 'ANNUAL'
                  ? plan.annualSavingsPercent > 0
                    ? `Switch to Annual (Save ${plan.annualSavingsPercent}%)`
                    : 'Switch to Annual'
                  : 'Switch to Monthly';
            } else if (plan.tier === 'FREE') {
              actionLabel = 'Downgrade to Starter';
            } else if (!isUpgrade) {
              actionLabel = `Switch to ${plan.name}`;
            }

            return (
              <div
                key={plan.tier}
                className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                  plan.highlighted
                    ? 'border-indigo-500 bg-indigo-50/30 ring-1 ring-indigo-500/20 dark:border-indigo-500/70 dark:bg-indigo-500/10'
                    : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      <Icon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                      {plan.name}
                    </span>
                    {isExactCurrent ? (
                      <Badge variant="success">Active</Badge>
                    ) : plan.badge ? (
                      <Badge variant={plan.highlighted ? 'accent' : 'neutral'}>
                        {plan.badge}
                      </Badge>
                    ) : null}
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    {plan.tagline}
                  </p>

                  <div className="mt-4 border-y border-zinc-100 py-3 dark:border-zinc-800">
                    <div className="flex items-baseline gap-1">
                      <span className="font-mono text-2xl font-bold tracking-tight">
                        {effectiveMonthly === 0 ? 'Free' : formatIdr(effectiveMonthly)}
                      </span>
                      {effectiveMonthly > 0 && (
                        <span className="text-xs text-zinc-500">/month</span>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      {displayPrice === 0
                        ? 'Included with every account'
                        : selectedCycle === 'ANNUAL'
                          ? `Billed ${formatIdr(displayPrice)} yearly`
                          : `Billed ${formatIdr(displayPrice)} monthly`}
                    </p>
                  </div>

                  <ul className="mt-4 space-y-2">
                    {plan.highlights.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2 text-xs leading-snug text-zinc-700 dark:text-zinc-300"
                      >
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5 pt-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      isExactCurrent
                        ? 'secondary'
                        : plan.highlighted
                          ? 'primary'
                          : plan.tier === 'FREE'
                            ? 'outline'
                            : 'primary'
                    }
                    className="w-full"
                    disabled={isExactCurrent || busyTier !== null}
                    onClick={() => {
                      if (plan.tier === 'FREE') {
                        setConfirmDowngrade(true);
                        return;
                      }
                      void applyPlanChange(plan.tier);
                    }}
                  >
                    {busyTier === plan.tier ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Processing...
                      </>
                    ) : (
                      actionLabel
                    )}
                  </Button>
                  {plan.tier !== 'FREE' && !isExactCurrent && (
                    <p className="mt-2 text-center text-[10px] text-zinc-400">
                      Checkout: {formatSubscriptionOrderLabel(getOrderTypeForPlanTier(plan.tier), plan.tier, selectedCycle)}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </dialog>
  );
}
