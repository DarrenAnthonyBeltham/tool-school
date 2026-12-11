import { canAccessStudio } from '@tool-school/shared';
import { Button, Card, CardContent, CardHeader, CardTitle } from '@tool-school/ui';
import Link from 'next/link';
import { redirect } from 'next/navigation';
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
      <div className="mx-auto max-w-xl px-4 py-16">
        <Card>
          <CardHeader>
            <CardTitle>Creator Studio Access Restricted</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm text-zinc-600 dark:text-zinc-400">
            <p>
              Your account role is <span className="font-mono font-medium">{user.role}</span>.
              Only verified Creators and Admins can access Creator Studio.
            </p>
            <Button variant="outline" asChild className="w-fit">
              <Link href="/courses">Back to Catalog</Link>
            </Button>
          </CardContent>
        </Card>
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