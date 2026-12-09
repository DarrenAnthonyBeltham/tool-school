import { buildPlanCatalog, getPlanDefinition } from '@tool-school/shared';
import { notFound, redirect } from 'next/navigation';
import { BillingPortalClient } from '@/components/billing-portal-client';
import { apiAuthServerFetch, getServerSession } from '@/lib/api-server';
import type { BillingOverviewResponse, CourseDetailResponse } from '@/lib/api-types';

export default async function BillingCheckoutCoursePage({
  params
}: {
  params: Promise<{ courseSlug: string }>;
}) {
  const { courseSlug } = await params;
  const user = await getServerSession();

  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/billing/checkout/${courseSlug}`)}`);
  }

  const [overview, checkoutCourse] = await Promise.all([
    apiAuthServerFetch<BillingOverviewResponse>('/api/billing/overview'),
    apiAuthServerFetch<CourseDetailResponse>(`/api/courses/${courseSlug}`)
  ]);

  if (!checkoutCourse) {
    notFound();
  }

  const fallbackPlan = getPlanDefinition(user.planTier);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <BillingPortalClient
        overview={
          overview ?? {
            subscription: {
              planTier: user.planTier,
              billingCycle: 'MONTHLY',
              aiProPriceIdr: 149000,
              aiMaxPriceIdr: 349000,
              activePlan: fallbackPlan,
              entitlements: fallbackPlan.entitlements,
              plans: buildPlanCatalog()
            },
            quota: {
              messagesUsed: 0,
              monthlyMessageLimit: fallbackPlan.entitlements.monthlyMessageLimit,
              quizzesUsed: 0,
              monthlyQuizLimit: fallbackPlan.entitlements.monthlyQuizLimit,
              summariesUsed: 0,
              totalTokensUsed: 0,
              resetsAt: new Date().toISOString()
            },
            ownedCourses: [],
            orders: []
          }
        }
        checkoutCourse={checkoutCourse}
      />
    </div>
  );
}
