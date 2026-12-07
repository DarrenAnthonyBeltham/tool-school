import { redirect } from 'next/navigation';
import { BillingPortalClient } from '@/components/billing-portal-client';
import { apiAuthServerFetch, getServerSession } from '@/lib/api-server';
import type { BillingOverviewResponse } from '@/lib/api-types';

export default async function BillingPage({
  searchParams
}: {
  searchParams: Promise<{ checkoutCourse?: string }>;
}) {
  const params = await searchParams;
  if (params.checkoutCourse) {
    redirect(`/billing/checkout/${encodeURIComponent(params.checkoutCourse)}`);
  }

  const user = await getServerSession();
  if (!user) {
    redirect('/login?next=/billing');
  }

  const overview = await apiAuthServerFetch<BillingOverviewResponse>(
    '/api/billing/overview'
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <BillingPortalClient
        overview={
          overview ?? {
            subscription: { planTier: user.planTier, aiProPriceIdr: 149000 },
            quota: {
              messagesUsed: 0,
              monthlyMessageLimit: user.planTier === 'PRO' ? 500 : 20,
              totalTokensUsed: 0,
              resetsAt: new Date().toISOString()
            },
            ownedCourses: [],
            orders: []
          }
        }
        checkoutCourse={null}
      />
    </div>
  );
}