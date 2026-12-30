'use client';

import {
  getPlanRank,
  type BillingCycle,
  type PlanComparisonRow,
  type PlanDefinition,
  type PlanTier
} from '@tool-school/shared';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@tool-school/ui';
import {
  ArrowRight,
  BookMarked,
  Check,
  Crown,
  FileText,
  Layers,
  Loader2,
  ShieldCheck,
  Zap
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { trackAnalyticsEvent } from '@/lib/analytics';
import { getPublicApiUrl } from '@/lib/api-client';
import type { SubscriptionChangeResponse } from '@/lib/api-types';
import { formatIdr } from '@/lib/format';
import { MotionReveal } from './motion-primitives';

interface PricingPlansClientProps {
  plans: PlanDefinition[];
  comparisonRows: PlanComparisonRow[];
  isAuthenticated: boolean;
  currentTier: PlanTier | null;
  currentBillingCycle: BillingCycle;
}

const VALUE_PILLARS = [
  {
    icon: Layers,
    title: 'Deeper Multi-Chapter RAG',
    description:
      'Scale retrieval context from 4 to 10 pgvector chunks per query so the AI Tutor connects invariants across chapters instead of isolated snippets.'
  },
  {
    icon: FileText,
    title: 'One-Click Executive Briefs',
    description:
      'Distill dense engineering chapters into TL;DR takeaways, reusable mental models, production gotchas, and exportable Markdown study sheets.'
  },
  {
    icon: BookMarked,
    title: 'Architect & Staff Interview Modes',
    description:
      'Switch your tutor and Auto-Quiz engine into real trade-off analysis and staff-level interview probing grounded strictly in your course curriculum.'
  }
] as const;

const FAQ_ITEMS = [
  {
    q: 'Do I still keep lifetime access to courses I purchased if I change my AI plan?',
    a: 'Yes. Every playbook you buy is owned permanently with lifetime reading and PDF access. Your Tool School AI Plan controls AI Tutor capacity, RAG depth, study modes, Executive Briefs, and Auto-Quiz limits across all your courses.'
  },
  {
    q: 'Can I upgrade, switch to annual billing, or downgrade later?',
    a: 'Yes. Open Manage Plan inside /billing anytime to upgrade from Starter to Builder Pro or Staff Max, switch to Annual billing for 20% savings, or downgrade back to Starter with one confirmation.'
  },
  {
    q: 'When does my monthly AI quota reset?',
    a: 'Message and quiz quotas reset automatically on the 1st of every month (UTC), and your live usage and token telemetry remain visible in the Billing Portal.'
  },
  {
    q: 'Do I get downloadable invoices for company learning reimbursements?',
    a: 'Yes. Every settled course purchase and AI plan order generates an official electronic PDF invoice immediately downloadable from your Order History in /billing.'
  }
] as const;

export function PricingPlansClient({
  plans,
  comparisonRows,
  isAuthenticated,
  currentTier,
  currentBillingCycle
}: PricingPlansClientProps) {
  const router = useRouter();
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(
    currentTier && currentTier !== 'FREE' ? currentBillingCycle : 'ANNUAL'
  );
  const [busyTier, setBusyTier] = useState<PlanTier | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    trackAnalyticsEvent({
      eventName: 'pricing_view',
      metadata: { currentTier: currentTier ?? 'ANON' }
    });
  }, [currentTier]);

  const annualDiscountPercent =
    plans.find((plan) => plan.annualSavingsPercent > 0)?.annualSavingsPercent ?? 0;

  async function handleSelectPlan(plan: PlanDefinition) {
    setErrorMessage(null);

    if (!isAuthenticated) {
      if (plan.tier === 'FREE') {
        router.push('/register');
        return;
      }
      router.push(`/login?next=${encodeURIComponent('/pricing')}`);
      return;
    }

    if (plan.tier === 'FREE') {
      router.push('/billing');
      return;
    }

    setBusyTier(plan.tier);
    try {
      const response = await fetch(
        `${getPublicApiUrl()}/api/billing/subscription/change`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            targetPlanTier: plan.tier,
            billingCycle
          })
        }
      );

      const body = (await response.json().catch(() => ({}))) as SubscriptionChangeResponse & {
        error?: { message?: string };
        message?: string;
      };

      if (!response.ok) {
        setErrorMessage(body.error?.message ?? body.message ?? 'Unable to start subscription checkout.');
        return;
      }

      if (body.checkoutUrl) {
        window.location.href = body.checkoutUrl;
        return;
      }

      router.push('/billing');
      router.refresh();
    } catch {
      setErrorMessage('Unable to connect to the billing service.');
    } finally {
      setBusyTier(null);
    }
  }

  const groupedCategories = Array.from(
    new Set(comparisonRows.map((row) => row.category))
  );

  return (
    <div className="flex flex-col">
      <section className="border-b border-black/10 bg-[#f8f6f1] dark:border-white/10 dark:bg-[#151618]">
        <div className="animate-hero-enter mx-auto max-w-3xl px-4 py-12 text-center sm:px-6 sm:py-16">
          <p className="font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
            Tool School AI plans
          </p>
          <h1 className="font-display mt-3 text-3xl font-normal tracking-[-0.025em] text-[#1a1917] sm:text-5xl dark:text-[#eceae4]">
            Study deeper across every engineering playbook
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-[#57534e] sm:text-base lg:text-lg dark:text-[#a4a096]">
            Every course includes lifetime reading and Starter tutor access. Upgrade for wider
            cross-chapter retrieval, Architect and Interview drills, executive briefs, and
            unlimited auto-quizzes.
          </p>

          <div className="mt-8 flex flex-col items-center gap-3">
            <div
              role="group"
              aria-label="Choose billing cadence"
              className="inline-flex items-center rounded-lg border border-black/10 bg-[#f2efe9] p-1 dark:border-white/10 dark:bg-[#101113]"
            >
              <button
                type="button"
                onClick={() => setBillingCycle('MONTHLY')}
                className={`cursor-pointer rounded-md px-4 py-1.5 text-sm font-medium transition-colors duration-150 ${
                  billingCycle === 'MONTHLY'
                    ? 'bg-[#fdfcf9] text-[#1a1917] shadow-[0_1px_2px_rgba(26,25,23,0.06)] dark:bg-[#24262b] dark:text-[#eceae4]'
                    : 'text-[#6f6a63] hover:text-[#1a1917] dark:text-[#848078] dark:hover:text-[#eceae4]'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('ANNUAL')}
                className={`flex cursor-pointer items-center gap-2 rounded-md px-4 py-1.5 text-sm font-medium transition-colors duration-150 ${
                  billingCycle === 'ANNUAL'
                    ? 'bg-[#fdfcf9] text-[#1a1917] shadow-[0_1px_2px_rgba(26,25,23,0.06)] dark:bg-[#24262b] dark:text-[#eceae4]'
                    : 'text-[#6f6a63] hover:text-[#1a1917] dark:text-[#848078] dark:hover:text-[#eceae4]'
                }`}
              >
                <span>Annual</span>
                {annualDiscountPercent > 0 && (
                  <span className="rounded bg-[#eef7f0] px-1.5 py-0.5 font-mono text-xs text-[#15803d] tabular-nums dark:bg-[#4ade80]/12 dark:text-[#86efac]">
                    Save {annualDiscountPercent}%
                  </span>
                )}
              </button>
            </div>
            <p className="text-xs text-[#6f6a63] dark:text-[#848078]">
              Instant activation · Downloadable PDF invoices · Switch or downgrade anytime in Billing
            </p>
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl space-y-16 px-4 py-12 sm:px-6 sm:py-14">

      {errorMessage && (
        <div className="mx-auto max-w-2xl rounded-xl border border-[#b91c1c]/25 bg-[#fef2f2] px-4 py-3 text-center text-sm text-[#b91c1c] dark:border-[#f87171]/25 dark:bg-[#f87171]/10 dark:text-[#fca5a5]">
          {errorMessage}
        </div>
      )}

      <section className="grid gap-6 md:grid-cols-3">
        {plans.map((plan, planIdx) => {
          const isCurrentPlan =
            isAuthenticated &&
            currentTier === plan.tier &&
            (plan.tier === 'FREE' || currentBillingCycle === billingCycle);
          const isSameTierDifferentCycle =
            isAuthenticated &&
            currentTier === plan.tier &&
            plan.tier !== 'FREE' &&
            currentBillingCycle !== billingCycle;
          const isUpgrade =
            !isAuthenticated ||
            !currentTier ||
            getPlanRank(plan.tier) > getPlanRank(currentTier);

          const isMax = plan.tier === 'MAX';
          const billedTotal =
            billingCycle === 'ANNUAL' ? plan.annualPriceIdr : plan.monthlyPriceIdr;
          const effectiveMonthly =
            billingCycle === 'ANNUAL' && plan.annualPriceIdr > 0
              ? Math.round(plan.annualPriceIdr / 12)
              : plan.monthlyPriceIdr;
          const yearlySavings =
            plan.monthlyPriceIdr > 0
              ? plan.monthlyPriceIdr * 12 - plan.annualPriceIdr
              : 0;

          let ctaText = plan.ctaLabel;
          if (isCurrentPlan) {
            ctaText = 'Current plan';
          } else if (isSameTierDifferentCycle) {
            ctaText =
              billingCycle === 'ANNUAL'
                ? plan.annualSavingsPercent > 0
                  ? `Switch to annual and save ${plan.annualSavingsPercent}%`
                  : 'Switch to annual'
                : 'Switch to monthly';
          } else if (isAuthenticated && plan.tier === 'FREE') {
            ctaText = 'Manage in billing';
          } else if (isAuthenticated && !isUpgrade) {
            ctaText = `Switch to ${plan.name}`;
          }

          return (
            <MotionReveal key={plan.tier} delayMs={planIdx * 50} className="h-full">
              <div
                className={`flex h-full flex-col justify-between rounded-xl border p-6 transition-colors duration-150 ${
                  plan.highlighted
                    ? 'border-[#1d4ed8]/40 border-t-2 border-t-[#1d4ed8] bg-[#fdfcf9] shadow-[0_8px_24px_rgba(26,25,23,0.06)] dark:border-[#60a5fa]/35 dark:border-t-[#60a5fa] dark:bg-[#1b1d20] dark:shadow-none'
                    : isMax
                      ? 'border-black/15 bg-[#1a1917] text-[#eceae4] dark:border-white/15 dark:bg-[#101113]'
                      : 'border-black/10 bg-[#fdfcf9] shadow-[0_1px_2px_rgba(26,25,23,0.05)] dark:border-white/10 dark:bg-[#1b1d20] dark:shadow-none'
                }`}
              >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border ${
                        isMax
                          ? 'border-white/12 bg-white/8 text-[#eceae4]'
                          : 'border-black/10 bg-[#f2efe9] text-[#57534e] dark:border-white/10 dark:bg-[#24262b] dark:text-[#a4a096]'
                      }`}
                    >
                      {plan.tier === 'MAX' ? (
                        <Crown className="h-4 w-4" strokeWidth={1.5} />
                      ) : plan.tier === 'PRO' ? (
                        <Layers className="h-4 w-4" strokeWidth={1.5} />
                      ) : (
                        <Zap className="h-4 w-4" strokeWidth={1.5} />
                      )}
                    </span>
                    <div>
                      <h2 className="text-lg font-semibold tracking-tight">{plan.name}</h2>
                      <p
                        className={`text-xs ${
                          isMax
                            ? 'text-[#a4a096]'
                            : 'text-[#6f6a63] dark:text-[#848078]'
                        }`}
                      >
                        {plan.audience}
                      </p>
                    </div>
                  </div>

                  {isCurrentPlan ? (
                    <Badge variant="success">Active</Badge>
                  ) : plan.badge ? (
                    <span
                      className={`rounded-md px-2.5 py-1 font-mono text-xs font-medium ${
                        plan.highlighted
                          ? 'bg-[#1d4ed8] text-white dark:bg-[#60a5fa] dark:text-[#101113]'
                          : 'border border-white/15 bg-white/10 text-[#eceae4]'
                      }`}
                    >
                      {plan.badge}
                    </span>
                  ) : null}
                </div>

                <p
                  className={`mt-4 text-sm leading-relaxed ${
                    isMax ? 'text-[#c9c5bc]' : 'text-[#57534e] dark:text-[#a4a096]'
                  }`}
                >
                  {plan.description}
                </p>

                <div
                  className={`mt-6 border-y py-5 ${
                    isMax
                      ? 'border-white/10'
                      : 'border-black/10 dark:border-white/10'
                  }`}
                >
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-3xl font-semibold tracking-tight tabular-nums">
                      {effectiveMonthly === 0 ? 'Free' : formatIdr(effectiveMonthly)}
                    </span>
                    {effectiveMonthly > 0 && (
                      <span
                        className={`text-xs ${
                          isMax ? 'text-[#a4a096]' : 'text-[#6f6a63] dark:text-[#848078]'
                        }`}
                      >
                        / month
                      </span>
                    )}
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
                    {billedTotal === 0 ? (
                      <span className={isMax ? 'text-[#a4a096]' : 'text-[#6f6a63] dark:text-[#848078]'}>
                        No credit card required
                      </span>
                    ) : billingCycle === 'ANNUAL' ? (
                      <>
                        <span className={isMax ? 'text-[#a4a096]' : 'text-[#6f6a63] dark:text-[#848078]'}>
                          {formatIdr(billedTotal)} billed yearly
                        </span>
                        <span className="rounded bg-[#15803d]/15 px-1.5 py-0.5 text-xs font-medium text-[#15803d] dark:text-[#4ade80]">
                          Save {formatIdr(yearlySavings)}/yr
                        </span>
                      </>
                    ) : (
                      <span className={isMax ? 'text-[#a4a096]' : 'text-[#6f6a63] dark:text-[#848078]'}>
                        Billed monthly · Cancel anytime
                      </span>
                    )}
                  </div>
                </div>

                <ul className="mt-6 space-y-3">
                  {plan.highlights.map((item) => (
                    <li
                      key={item}
                      className={`flex items-start gap-2.5 text-sm leading-snug ${
                        isMax ? 'text-[#eceae4]' : 'text-[#1a1917] dark:text-[#eceae4]'
                      }`}
                    >
                      <Check
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          isMax
                            ? 'text-[#60a5fa]'
                            : 'text-[#1d4ed8] dark:text-[#60a5fa]'
                        }`}
                        strokeWidth={1.75}
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8">
                <Button
                  type="button"
                  size="lg"
                  variant={
                    isCurrentPlan
                      ? 'secondary'
                      : plan.highlighted
                        ? 'primary'
                        : isMax
                          ? 'primary'
                          : 'outline'
                  }
                  disabled={isCurrentPlan || busyTier !== null}
                  onClick={() => void handleSelectPlan(plan)}
                  className={`w-full ${
                    isMax && !isCurrentPlan
                      ? 'bg-[#eceae4] text-[#151618] hover:bg-[#d8d4cb]'
                      : ''
                  }`}
                >
                  {busyTier === plan.tier ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Redirecting to checkout...
                    </>
                  ) : (
                    <>
                      {ctaText}
                      {!isCurrentPlan && <ArrowRight className="h-4 w-4" strokeWidth={1.5} />}
                    </>
                  )}
                </Button>
              </div>
              </div>
            </MotionReveal>
          );
        })}
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {VALUE_PILLARS.map((pillar, idx) => {
          const Icon = pillar.icon;
          return (
            <MotionReveal key={pillar.title} delayMs={idx * 50} className="h-full">
              <Card className="h-full">
                <CardHeader>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-black/10 bg-[#f2efe9] text-[#57534e] dark:border-white/10 dark:bg-[#24262b] dark:text-[#a4a096]">
                    <Icon className="h-4 w-4" strokeWidth={1.5} />
                  </span>
                  <CardTitle className="mt-3 text-base">{pillar.title}</CardTitle>
                </CardHeader>
                <CardContent className="text-sm leading-relaxed text-[#57534e] dark:text-[#a4a096]">
                  {pillar.description}
                </CardContent>
              </Card>
            </MotionReveal>
          );
        })}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2
              id="plan-comparison-heading"
              className="font-display text-2xl font-normal tracking-[-0.02em] text-[#1a1917] dark:text-[#eceae4]"
            >
              Compare every capability
            </h2>
            <p className="mt-1 text-sm text-[#57534e] dark:text-[#a4a096]">
              Clear entitlements mapped to the tutor, auto-quiz, and executive brief engines.
            </p>
          </div>
          {isAuthenticated && (
            <Button variant="outline" size="sm" asChild>
              <Link href="/billing">Open billing portal</Link>
            </Button>
          )}
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="plan-comparison-heading"
          className="plan-comparison-region rounded-xl border border-black/10 bg-[#fdfcf9] dark:border-white/10 dark:bg-[#1b1d20]"
        >
          <table className="plan-comparison-table w-full text-left text-sm tabular-nums">
            <caption className="sr-only">
              Feature comparison across Tool School Starter, Builder Pro, and Staff Max plans
            </caption>
            <thead className="border-b border-black/10 bg-[#f2efe9] text-xs font-medium text-[#6f6a63] dark:border-white/10 dark:bg-[#101113] dark:text-[#848078]">
              <tr>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Capability
                </th>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Starter
                </th>
                <th
                  scope="col"
                  className="bg-[#1d4ed8]/[0.06] px-5 py-3.5 font-medium text-[#1d4ed8] dark:bg-[#60a5fa]/10 dark:text-[#93c5fd]"
                >
                  Builder Pro
                </th>
                <th scope="col" className="px-5 py-3.5 font-medium">
                  Staff Max
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10 dark:divide-white/10">
              {groupedCategories.map((category) => (
                comparisonRows
                  .filter((row) => row.category === category)
                  .map((row) => (
                    <tr key={row.feature}>
                      <th
                        scope="row"
                        className="bg-[#fdfcf9] px-5 py-3.5 font-medium text-[#1a1917] dark:bg-[#1b1d20] dark:text-[#eceae4]"
                      >
                        <span className="block">{row.feature}</span>
                        <span className="font-mono text-xs font-normal text-[#6f6a63] dark:text-[#848078]">
                          {row.category}
                        </span>
                      </th>
                      <td
                        data-plan="Starter"
                        className="px-5 py-3.5 text-[#57534e] dark:text-[#a4a096]"
                      >
                        {row.values.FREE}
                      </td>
                      <td
                        data-plan="Builder Pro"
                        className="bg-[#1d4ed8]/[0.04] px-5 py-3.5 font-medium text-[#1a1917] dark:bg-[#60a5fa]/[0.06] dark:text-[#eceae4]"
                      >
                        {row.values.PRO}
                      </td>
                      <td
                        data-plan="Staff Max"
                        className="px-5 py-3.5 font-medium text-[#1a1917] dark:text-[#eceae4]"
                      >
                        {row.values.MAX}
                      </td>
                    </tr>
                  ))
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]" strokeWidth={1.5} />
          <h2 className="font-display text-2xl font-normal tracking-[-0.02em] text-[#1a1917] dark:text-[#eceae4]">
            Frequently asked questions
          </h2>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {FAQ_ITEMS.map((item, idx) => (
            <MotionReveal key={item.q} delayMs={idx * 40} className="h-full">
              <Card className="h-full">
                <CardHeader>
                  <CardTitle className="text-sm font-medium">{item.q}</CardTitle>
                </CardHeader>
                <CardContent className="text-sm leading-relaxed text-[#57534e] dark:text-[#a4a096]">
                  {item.a}
                </CardContent>
              </Card>
            </MotionReveal>
          ))}
        </div>
      </section>
      </div>
    </div>
  );
}
