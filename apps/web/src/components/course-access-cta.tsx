'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@tool-school/ui';
import { ArrowRight, Loader2, LockOpen, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  captureReferralFromLocation,
  claimPendingReferralIfAny,
  trackAnalyticsEvent
} from '@/lib/analytics';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import type { CheckoutResponse, CourseDetailResponse } from '@/lib/api-types';
import { formatIdr } from '@/lib/format';

export function CourseAccessCta({
  slug,
  priceIdr,
  hasFreePreview
}: {
  slug: string;
  priceIdr: number;
  hasFreePreview: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [enrollingFree, setEnrollingFree] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ['course-access', slug],
    queryFn: () => apiClientFetch<CourseDetailResponse>(`/api/courses/${slug}`)
  });

  const isEnrolled = data?.isEnrolled ?? false;
  const isFree = priceIdr <= 0;

  useEffect(() => {
    captureReferralFromLocation();
  }, []);

  async function handleInstantFreeEnroll() {
    setEnrollingFree(true);
    setErrorMessage(null);

    try {
      await apiClientFetch<CheckoutResponse>('/api/checkout', {
        method: 'POST',
        body: JSON.stringify({
          orderType: 'COURSE_PURCHASE',
          courseSlug: slug
        })
      });
      trackAnalyticsEvent({
        eventName: 'free_enroll',
        courseSlug: slug
      });
      await claimPendingReferralIfAny();
      await queryClient.invalidateQueries({ queryKey: ['course-access', slug] });
      router.push(`/learn/${slug}`);
      router.refresh();
    } catch (error) {
      if (error instanceof ClientApiError && error.status === 401) {
        router.push(`/register?next=${encodeURIComponent(`/courses/${slug}`)}`);
        return;
      }
      if (error instanceof ClientApiError && error.status === 409) {
        router.push(`/learn/${slug}`);
        return;
      }
      setErrorMessage(
        error instanceof ClientApiError
          ? error.message
          : 'Unable to complete free enrollment right now.'
      );
    } finally {
      setEnrollingFree(false);
    }
  }

  if (isEnrolled) {
    return (
      <Button size="lg" className="w-full" asChild>
        <Link href={`/learn/${slug}`}>
          <LockOpen className="h-4 w-4" />
          Continue Learning
        </Link>
      </Button>
    );
  }

  if (isFree) {
    return (
      <div className="flex flex-col gap-2.5">
        <Button
          type="button"
          size="lg"
          className="w-full"
          disabled={enrollingFree}
          onClick={() => void handleInstantFreeEnroll()}
        >
          {enrollingFree ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Enrolling Free...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Enroll Free — Start Now
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>
        {hasFreePreview && (
          <Button size="md" variant="outline" className="w-full" asChild>
            <Link href={`/learn/${slug}`}>Preview Chapters First</Link>
          </Button>
        )}
        {errorMessage && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{errorMessage}</p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5">
      <Button size="lg" className="w-full" asChild>
        <Link
          href={`/billing/checkout/${slug}`}
          onClick={() =>
            trackAnalyticsEvent({
              eventName: 'checkout_start',
              courseSlug: slug,
              metadata: { priceIdr }
            })
          }
        >
          Purchase Playbook — {formatIdr(priceIdr)}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </Button>
      {hasFreePreview && (
        <Button size="md" variant="outline" className="w-full" asChild>
          <Link href={`/learn/${slug}`}>Read Free Preview</Link>
        </Button>
      )}
    </div>
  );
}
