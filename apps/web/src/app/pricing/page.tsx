import { Button } from '@tool-school/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PricingPlansClient } from '@/components/pricing-plans-client';
import {
  apiAuthServerFetch,
  apiPublicServerFetch,
  getServerSession,
  hasServerSessionCookie
} from '@/lib/api-server';
import type { BillingOverviewResponse, BillingPlansResponse } from '@/lib/api-types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Pricing & AI Plans',
  description:
    'Compare Starter, Builder Pro, and Staff Max plans for Tool School AI Tutor, deep pgvector RAG synthesis, Executive Briefs, and unlimited Auto-Quizzes.'
};

export default async function PricingPage() {
  const hasCookie = await hasServerSessionCookie();
  const [plansPayload, session, overview] = await Promise.all([
    apiPublicServerFetch<BillingPlansResponse>('/api/billing/plans', {
      revalidate: 60
    }).catch(() => null),
    hasCookie ? getServerSession().catch(() => null) : Promise.resolve(null),
    hasCookie
      ? apiAuthServerFetch<BillingOverviewResponse>('/api/billing/overview').catch(
          () => null
        )
      : Promise.resolve(null)
  ]);

  if (!plansPayload) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center sm:px-6">
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Unable to load AI plans right now
          </h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            Live plan pricing and entitlements could not be fetched from the billing service. Please try again in a moment.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Button asChild>
              <Link href="/pricing">Retry</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/courses">Browse Courses</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <PricingPlansClient
      plans={plansPayload.plans}
      comparisonRows={plansPayload.comparisonRows}
      isAuthenticated={Boolean(session)}
      currentTier={overview?.subscription.planTier ?? session?.planTier ?? null}
      currentBillingCycle={overview?.subscription.billingCycle ?? 'MONTHLY'}
    />
  );
}
