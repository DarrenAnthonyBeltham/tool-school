import { Button } from '@tool-school/ui';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { BillingPortalClient } from '@/components/billing-portal-client';
import {
  apiAuthServerFetch,
  getServerSession,
  hasServerSessionCookie
} from '@/lib/api-server';
import type { BillingOverviewResponse, CourseDetailResponse } from '@/lib/api-types';

export default async function BillingCheckoutCoursePage({
  params
}: {
  params: Promise<{ courseSlug: string }>;
}) {
  const { courseSlug } = await params;
  const hasCookie = await hasServerSessionCookie();
  if (!hasCookie) {
    redirect(`/login?next=${encodeURIComponent(`/billing/checkout/${courseSlug}`)}`);
  }

  const [user, overview, checkoutCourse] = await Promise.all([
    getServerSession(),
    apiAuthServerFetch<BillingOverviewResponse>('/api/billing/overview').catch(() => null),
    apiAuthServerFetch<CourseDetailResponse>(`/api/courses/${courseSlug}`).catch(() => null)
  ]);

  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/billing/checkout/${courseSlug}`)}`);
  }

  if (!checkoutCourse) {
    notFound();
  }

  if (!overview) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center sm:px-6">
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Billing overview unavailable
          </h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            We could not load your live billing profile. Please retry or return to the billing portal.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Button asChild>
              <Link href={`/billing/checkout/${courseSlug}`}>Retry</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/billing">Open Billing Portal</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <BillingPortalClient
        overview={overview}
        checkoutCourse={checkoutCourse}
      />
    </div>
  );
}
