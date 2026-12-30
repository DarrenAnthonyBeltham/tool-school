'use client';

import {
  formatSubscriptionOrderLabel,
  type BillingCycle,
  type OrderType,
  type PlanTier
} from '@tool-school/shared';
import { Button } from '@tool-school/ui';
import { ArrowRight, CheckCircle2, Clock, Loader2, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { getPublicApiUrl } from '@/lib/api-client';

interface VerifyResult {
  orderId: string;
  status: string;
  orderType: OrderType;
  targetPlanTier?: PlanTier | null;
  billingCycle?: BillingCycle | null;
  courseSlug: string | null;
  courseTitle: string | null;
}

const NON_SUCCESS_MIDTRANS_STATUSES = new Set([
  'deny',
  'cancel',
  'expire',
  'failure'
]);

export function PaymentSuccessModal({
  onSettled
}: {
  onSettled?: () => void | Promise<void>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<'verifying' | 'paid' | 'pending'>('verifying');
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [targetOrderId, setTargetOrderId] = useState<string | null>(null);
  const onSettledRef = useRef(onSettled);
  onSettledRef.current = onSettled;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get('orderId') ?? params.get('order_id');
    const paymentFlag = params.get('payment')?.toLowerCase();
    const midtransStatus = params.get('transaction_status')?.toLowerCase();

    if (!orderId || (!paymentFlag && !midtransStatus)) {
      return;
    }

    if (
      paymentFlag === 'cancelled' ||
      paymentFlag === 'failed' ||
      (midtransStatus && NON_SUCCESS_MIDTRANS_STATUSES.has(midtransStatus))
    ) {
      window.history.replaceState(null, '', '/billing');
      return;
    }

    window.history.replaceState(null, '', '/billing');
    setTargetOrderId(orderId);
    setOpen(true);
  }, []);

  useEffect(() => {
    if (!targetOrderId) {
      return;
    }

    let cancelled = false;

    async function verifyOrder(orderId: string) {
      const maxAttempts = 4;

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (cancelled) return;

        try {
          const response = await fetch(
            `${getPublicApiUrl()}/api/billing/orders/${encodeURIComponent(orderId)}/verify`,
            {
              method: 'POST',
              credentials: 'include'
            }
          );

          if (response.ok) {
            const data = (await response.json()) as VerifyResult;
            if (cancelled) return;

            setResult(data);
            if (data.status === 'PAID') {
              setState('paid');
              await onSettledRef.current?.();
              router.refresh();
              return;
            }
            if (data.status === 'FAILED' || data.status === 'EXPIRED' || data.status === 'REFUNDED') {
              setState('pending');
              await onSettledRef.current?.();
              router.refresh();
              return;
            }
          }
        } catch {
          void 0;
        }

        await new Promise((resolve) => setTimeout(resolve, 1500));
      }

      if (!cancelled) {
        setState('pending');
        await onSettledRef.current?.();
        router.refresh();
      }
    }

    void verifyOrder(targetOrderId);

    return () => {
      cancelled = true;
    };
  }, [router, targetOrderId]);

  if (!open) {
    return null;
  }

  const paidMessage = result?.courseTitle
    ? `${result.courseTitle} is now unlocked and added to your Owned Courses.`
    : result
      ? `${formatSubscriptionOrderLabel(result.orderType, result.targetPlanTier, result.billingCycle)} is now active on your account.`
      : 'Your Tool School AI subscription is now active.';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-950">
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close popup"
          className="absolute right-4 top-4 rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-900 dark:hover:text-zinc-300"
        >
          <X className="h-4 w-4" />
        </button>

        {state === 'verifying' && (
          <div className="flex flex-col items-center py-4 text-center">
            <Loader2 className="h-10 w-10 animate-spin text-indigo-600" />
            <h2 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-zinc-50">
              Confirming your payment...
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Activating your access and refreshing your billing profile.
            </p>
          </div>
        )}

        {state === 'paid' && (
          <div className="flex flex-col items-center py-2 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-zinc-50">
              Payment Completed!
            </h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              {paidMessage}
            </p>

            <div className="mt-6 flex w-full flex-col gap-2 sm:flex-row">
              {result?.courseSlug && (
                <Link href={`/learn/${result.courseSlug}`} className="flex-1">
                  <Button className="w-full">
                    Start Learning
                    <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                </Link>
              )}
              <Button
                type="button"
                variant={result?.courseSlug ? 'outline' : 'primary'}
                onClick={() => setOpen(false)}
                className={result?.courseSlug ? '' : 'w-full'}
              >
                View Billing
              </Button>
            </div>
          </div>
        )}

        {state === 'pending' && (
          <div className="flex flex-col items-center py-2 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
              <Clock className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-zinc-50">
              Payment Processing
            </h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              The payment provider has not settled this transaction yet. Once you complete payment, refresh this page to see your updated access.
            </p>
            <Button
              type="button"
              onClick={() => {
                setOpen(false);
                router.refresh();
              }}
              className="mt-6 w-full"
            >
              Got it
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
