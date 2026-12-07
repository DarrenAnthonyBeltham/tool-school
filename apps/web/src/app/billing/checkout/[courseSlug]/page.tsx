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
        checkoutCourse={checkoutCourse}
      />
    </div>
  );
}