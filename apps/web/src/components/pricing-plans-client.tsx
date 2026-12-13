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
  Sparkles,
  Zap
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { trackAnalyticsEvent } from '@/lib/analytics';
import { getPublicApiUrl } from '@/lib/api-client';
import type { SubscriptionChangeResponse } from '@/lib/api-types';
import { formatIdr } from '@/lib/format';
import { AmbientAurora, MotionReveal, SpotlightCard } from './motion-primitives';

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
      <section className="relative overflow-hidden border-b border-zinc-200/80 bg-hero-atmosphere dark:border-zinc-800/80">
        <AmbientAurora variant="hero" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-grid-subtle [mask-image:linear-gradient(to_bottom,white,transparent_95%)]"
        />
        <div className="animate-hero-enter relative mx-auto max-w-3xl px-4 py-12 text-center sm:px-6 sm:py-16">
          <Badge variant="accent">Tool School AI Plans</Badge>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-zinc-900 sm:text-5xl dark:text-zinc-50">
            Turn dense technical playbooks into{' '}
            <span className="animate-gradient-text bg-gradient-to-r from-indigo-600 via-violet-500 to-emerald-500 bg-clip-text text-transparent dark:from-indigo-400 dark:via-violet-400 dark:to-emerald-400">
              production mastery
            </span>
            .
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-zinc-600 sm:text-base lg:text-lg dark:text-zinc-400">
            Every course includes lifetime reading and Starter AI guidance. Upgrade your AI Plan to unlock deeper pgvector synthesis, Architect &amp; Interview study modes, one-click Executive Briefs, and unlimited Auto-Quizzes across your entire library.
          </p>

          <div className="mt-8 flex flex-col items-center gap-3">
            <div
              role="group"
              aria-label="Choose billing cadence"
              className="inline-flex items-center rounded-xl border border-zinc-200/90 bg-white/90 p-1 shadow-sm backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-900/90"
            >
              <button
                type="button"
                onClick={() => setBillingCycle('MONTHLY')}
                className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition-all ${
                  billingCycle === 'MONTHLY'
                    ? 'bg-zinc-900 text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('ANNUAL')}
                className={`flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-all ${
                  billingCycle === 'ANNUAL'
                    ? 'bg-zinc-900 text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <span>Annual</span>
                {annualDiscountPercent > 0 && (
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300">
                    Save {annualDiscountPercent}%
                  </span>
                )}
              </button>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Instant activation · Downloadable PDF invoices · Switch or downgrade anytime in Billing
            </p>
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl space-y-16 px-4 py-12 sm:px-6 sm:py-14">

      {errorMessage && (
        <div className="mx-auto max-w-2xl rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-center text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {errorMessage}
        </div>
      )}

      <section className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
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
            ctaText = 'Current Plan';
          } else if (isSameTierDifferentCycle) {
            ctaText =
              billingCycle === 'ANNUAL'
                ? plan.annualSavingsPercent > 0
                  ? `Switch to Annual & Save ${plan.annualSavingsPercent}%`
                  : 'Switch to Annual'
                : 'Switch to Monthly';
          } else if (isAuthenticated && plan.tier === 'FREE') {
            ctaText = 'Manage in Billing';
          } else if (isAuthenticated && !isUpgrade) {
            ctaText = `Switch to ${plan.name}`;
          }

          return (
            <MotionReveal key={plan.tier} delayMs={planIdx * 90} className="h-full">
              <SpotlightCard
                tint={plan.highlighted ? 'indigo' : isMax ? 'violet' : 'sky'}
                className={`relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border p-7 transition-all duration-300 hover:-translate-y-1 ${
                  plan.highlighted
                    ? 'shimmer-overlay border-indigo-500 bg-white shadow-xl shadow-indigo-500/12 ring-1 ring-indigo-500/30 dark:border-indigo-400/70 dark:bg-zinc-900'
                    : isMax
                      ? 'border-zinc-800 bg-zinc-950 text-zinc-50 shadow-xl hover:border-indigo-500/50 dark:border-zinc-700 dark:bg-zinc-900/95'
                      : 'border-zinc-200/90 bg-white shadow-2xs hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/70'
                }`}
              >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                        plan.highlighted
                          ? 'bg-indigo-600 text-white'
                          : isMax
                            ? 'bg-indigo-500/20 text-indigo-300'
                            : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                      }`}
                    >
                      {plan.tier === 'MAX' ? (
                        <Crown className="h-4 w-4" />
                      ) : plan.tier === 'PRO' ? (
                        <Sparkles className="h-4 w-4" />
                      ) : (
                        <Zap className="h-4 w-4" />
                      )}
                    </span>
                    <div>
                      <h2 className="text-lg font-bold tracking-tight">{plan.name}</h2>
                      <p
                        className={`text-[11px] font-medium ${
                          isMax
                            ? 'text-zinc-400'
                            : 'text-zinc-500 dark:text-zinc-400'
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
                      className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold ${
                        plan.highlighted
                          ? 'bg-indigo-600 text-white'
                          : 'border border-indigo-400/30 bg-indigo-500/15 text-indigo-200'
                      }`}
                    >
                      {plan.badge}
                    </span>
                  ) : null}
                </div>

                <p
                  className={`mt-4 text-sm leading-relaxed ${
                    isMax ? 'text-zinc-300' : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {plan.description}
                </p>

                <div
                  className={`mt-6 border-y py-5 ${
                    isMax
                      ? 'border-zinc-800'
                      : 'border-zinc-100 dark:border-zinc-800'
                  }`}
                >
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-3xl font-bold tracking-tight">
                      {effectiveMonthly === 0 ? 'Free' : formatIdr(effectiveMonthly)}
                    </span>
                    {effectiveMonthly > 0 && (
                      <span
                        className={`text-xs ${
                          isMax ? 'text-zinc-400' : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        / month
                      </span>
                    )}
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-xs">
                    {billedTotal === 0 ? (
                      <span className={isMax ? 'text-zinc-400' : 'text-zinc-500'}>
                        No credit card required
                      </span>
                    ) : billingCycle === 'ANNUAL' ? (
                      <>
                        <span className={isMax ? 'text-zinc-400' : 'text-zinc-500'}>
                          {formatIdr(billedTotal)} billed yearly
                        </span>
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
                          Save {formatIdr(yearlySavings)}/yr
                        </span>
                      </>
                    ) : (
                      <span className={isMax ? 'text-zinc-400' : 'text-zinc-500'}>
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
                        isMax ? 'text-zinc-200' : 'text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      <Check
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          isMax
                            ? 'text-indigo-400'
                            : 'text-indigo-600 dark:text-indigo-400'
                        }`}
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
                      ? 'bg-indigo-500 text-white hover:bg-indigo-400'
                      : ''
                  }`}
                >
                  {busyTier === plan.tier ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Redirecting to Checkout...
                    </>
                  ) : (
                    <>
                      {ctaText}
                      {!isCurrentPlan && <ArrowRight className="h-4 w-4" />}
                    </>
                  )}
                </Button>
              </div>
              </SpotlightCard>
            </MotionReveal>
          );
        })}
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {VALUE_PILLARS.map((pillar, idx) => {
          const Icon = pillar.icon;
          return (
            <MotionReveal key={pillar.title} delayMs={idx * 85} className="h-full">
              <SpotlightCard className="h-full rounded-2xl border border-zinc-200/90 bg-white shadow-2xs transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md dark:border-zinc-800/90 dark:bg-zinc-900/80">
                <CardHeader>
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                    <Icon className="h-4 w-4" />
                  </span>
                  <CardTitle className="mt-3 text-base">{pillar.title}</CardTitle>
                </CardHeader>
                <CardContent className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {pillar.description}
                </CardContent>
              </SpotlightCard>
            </MotionReveal>
          );
        })}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2
              id="plan-comparison-heading"
              className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50"
            >
              Compare every AI capability
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Clear entitlements mapped directly to the Tool School AI Tutor, Auto-Quiz, and Executive Brief engines.
            </p>
          </div>
          {isAuthenticated && (
            <Button variant="outline" size="sm" asChild>
              <Link href="/billing">Open Billing Portal</Link>
            </Button>
          )}
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="plan-comparison-heading"
          className="plan-comparison-region rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950"
        >
          <table className="plan-comparison-table w-full text-left text-sm">
            <caption className="sr-only">
              Feature comparison across Tool School Starter, Builder Pro, and Staff Max plans
            </caption>
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              <tr>
                <th scope="col" className="px-5 py-3.5 font-semibold">
                  Capability
                </th>
                <th scope="col" className="px-5 py-3.5 font-semibold">
                  Starter
                </th>
                <th
                  scope="col"
                  className="bg-indigo-50/70 px-5 py-3.5 font-semibold text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300"
                >
                  Builder Pro
                </th>
                <th scope="col" className="px-5 py-3.5 font-semibold">
                  Staff Max
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
              {groupedCategories.map((category) => (
                comparisonRows
                  .filter((row) => row.category === category)
                  .map((row) => (
                    <tr key={row.feature}>
                      <th
                        scope="row"
                        className="bg-white px-5 py-3.5 font-medium text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100"
                      >
                        <span className="block">{row.feature}</span>
                        <span className="font-mono text-[10px] font-normal uppercase tracking-wide text-zinc-400">
                          {row.category}
                        </span>
                      </th>
                      <td
                        data-plan="Starter"
                        className="px-5 py-3.5 text-zinc-600 dark:text-zinc-400"
                      >
                        {row.values.FREE}
                      </td>
                      <td
                        data-plan="Builder Pro"
                        className="bg-indigo-50/35 px-5 py-3.5 font-medium text-indigo-950 dark:bg-indigo-500/5 dark:text-indigo-200"
                      >
                        {row.values.PRO}
                      </td>
                      <td
                        data-plan="Staff Max"
                        className="px-5 py-3.5 font-medium text-zinc-900 dark:text-zinc-100"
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

      <section className="space-y-6">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Frequently Asked Questions
          </h2>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {FAQ_ITEMS.map((item, idx) => (
            <MotionReveal key={item.q} delayMs={idx * 70} className="h-full">
              <Card className="h-full transition-colors hover:border-indigo-300/70 dark:hover:border-indigo-500/40">
                <CardHeader>
                  <CardTitle className="text-sm font-semibold">{item.q}</CardTitle>
                </CardHeader>
                <CardContent className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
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
