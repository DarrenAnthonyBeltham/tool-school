import { canAccessStudio } from '@tool-school/shared';
import { Button, Card, CardContent, CardHeader, CardTitle } from '@tool-school/ui';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CreatorActivationCard } from '@/components/creator-activation-card';
import { StudioDashboardClient } from '@/components/studio-dashboard-client';
import { apiAuthServerFetch, getServerSession } from '@/lib/api-server';
import type { StudioAnalyticsResponse, StudioCourseRecord } from '@/lib/api-types';

export default async function StudioPage() {
  const user = await getServerSession();
  if (!user) {
    redirect('/login?next=/studio');
  }

  if (!canAccessStudio(user)) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-14 sm:px-6">
        <CreatorActivationCard />
        <div>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/courses">Back to Catalog</Link>
          </Button>
        </div>
      </div>
    );
  }

  const [coursesData, analyticsData, pendingLabsData, payoutsData] = await Promise.all([
    apiAuthServerFetch<{ items: StudioCourseRecord[] }>('/api/studio/courses'),
    apiAuthServerFetch<StudioAnalyticsResponse>('/api/studio/analytics'),
    apiAuthServerFetch<{
      items: Array<{
        id: string;
        labTitle: string;
        courseId: string;
        courseTitle: string;
        studentName: string;
        repoUrl: string;
        submittedAt: string;
        hoursElapsed: number;
        isOverdue: boolean;
      }>;
    }>('/api/studio/pending-labs').catch(() => null),
    apiAuthServerFetch<{
      items: Array<{
        id: string;
        orderId: string;
        courseTitle: string | null;
        grossIdr: number;
        platformFeeIdr: number;
        netIdr: number;
        orderStatus: string;
        promoCode: string | null;
        createdAt: string;
      }>;
    }>('/api/studio/payouts').catch(() => null)
  ]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <StudioDashboardClient
        initialCourses={coursesData?.items ?? []}
        initialPendingLabs={pendingLabsData?.items ?? []}
        initialPayouts={payoutsData?.items ?? []}
        analytics={
          analyticsData ?? {
            summary: {
              grossSalesIdr: 0,
              platformFeeIdr: 0,
              netEarningsIdr: 0,
              activeEnrollments: 0,
              publishedCourses: 0
            },
            topAskedChapters: []
          }
        }
      />
    </div>
  );
}