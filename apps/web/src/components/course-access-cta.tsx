'use client';

import { useQuery } from '@tanstack/react-query';
import { Button } from '@tool-school/ui';
import { ArrowRight, LockOpen } from 'lucide-react';
import Link from 'next/link';
import { apiClientFetch } from '@/lib/api-client';
import type { CourseDetailResponse } from '@/lib/api-types';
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
  const { data } = useQuery({
    queryKey: ['course-access', slug],
    queryFn: () => apiClientFetch<CourseDetailResponse>(`/api/courses/${slug}`)
  });

  const isEnrolled = data?.isEnrolled ?? false;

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

  return (
    <div className="flex flex-col gap-2.5">
      <Button size="lg" className="w-full" asChild>
        <Link href={`/billing/checkout/${slug}`}>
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