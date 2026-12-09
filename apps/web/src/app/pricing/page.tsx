import { buildPlanCatalog, buildPlanComparisonRows } from '@tool-school/shared';
import type { Metadata } from 'next';
import { PricingPlansClient } from '@/components/pricing-plans-client';
import {
  apiAuthServerFetch,
  apiPublicServerFetch,
  getServerSession
} from '@/lib/api-server';
import type { BillingOverviewResponse, BillingPlansResponse } from '@/lib/api-types';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Pricing & AI Plans',
  description:
    'Compare Starter, Builder Pro, and Staff Max plans for Tool School AI Tutor, deep pgvector RAG synthesis, Executive Briefs, and unlimited Auto-Quizzes.'
};

export default async function PricingPage() {
  const [plansPayload, session] = await Promise.all([
    apiPublicServerFetch<BillingPlansResponse>('/api/billing/plans', {
      revalidate: 60
    }).catch(() => null),
    getServerSession().catch(() => null)
  ]);

  const overview = session
    ? await apiAuthServerFetch<BillingOverviewResponse>('/api/billing/overview').catch(
        () => null
      )
    : null;

  const plans = plansPayload?.plans ?? buildPlanCatalog();
  const comparisonRows = plansPayload?.comparisonRows ?? buildPlanComparisonRows();

  return (
    <PricingPlansClient
      plans={plans}
      comparisonRows={comparisonRows}
      isAuthenticated={Boolean(session)}
      currentTier={overview?.subscription.planTier ?? session?.planTier ?? null}
      currentBillingCycle={overview?.subscription.billingCycle ?? 'MONTHLY'}
    />
  );
}
