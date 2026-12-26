import { Button } from '@tool-school/ui';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BillingPortalClient } from '@/components/billing-portal-client';
import {
  apiAuthServerFetch,
  getServerSession,
  hasServerSessionCookie
} from '@/lib/api-server';
import type { BillingOverviewResponse, CourseDetailResponse } from '@/lib/api-types';

export default async function BillingPage({
  searchParams
}: {
  searchParams: Promise<{
    course?: string;
    courseSlug?: string;
    orderId?: string;
  }>;
}) {
  const hasCookie = await hasServerSessionCookie();
  if (!hasCookie) {
    redirect('/login?next=/billing');
  }

  const params = await searchParams;
  const targetCourseSlug = (params.course ?? params.courseSlug)?.trim() || null;

  const [user, overview, checkoutCourse] = await Promise.all([
    getServerSession(),
    apiAuthServerFetch<BillingOverviewResponse>('/api/billing/overview').catch(() => null),
    targetCourseSlug
      ? apiAuthServerFetch<CourseDetailResponse>(
          `/api/courses/${encodeURIComponent(targetCourseSlug)}`
        ).catch(() => null)
      : Promise.resolve(null)
  ]);

  if (!user) {
    redirect('/login?next=/billing');
  }

  if (!overview) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center sm:px-6">
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Billing overview unavailable
          </h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            Unable to load your live billing profile right now. Please try again.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Button asChild>
              <Link href="/billing">Retry</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/courses">Browse Courses</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const filteredCheckoutCourse =
    checkoutCourse &&
    !overview.ownedCourses.some(
      (owned) =>
        owned.courseId === checkoutCourse.course.id ||
        owned.courseSlug === checkoutCourse.course.slug
    )
      ? checkoutCourse
      : null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <BillingPortalClient
        overview={overview}
        checkoutCourse={filteredCheckoutCourse}
        sandboxOrderId={params.orderId}
      />
    </div>
  );
}
