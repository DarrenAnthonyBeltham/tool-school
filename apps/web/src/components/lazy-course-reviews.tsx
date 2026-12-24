'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';

const CourseReviewsSection = dynamic(
  () =>
    import('./course-reviews-section').then((mod) => ({
      default: mod.CourseReviewsSection
    })),
  {
    ssr: false,
    loading: () => (
      <div className="h-48 animate-pulse rounded-2xl border border-zinc-200/80 bg-zinc-50/70 dark:border-zinc-800/80 dark:bg-zinc-900/40" />
    )
  }
);

export function LazyCourseReviews({ courseSlug }: { courseSlug: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [shouldLoad, setShouldLoad] = useState(false);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || shouldLoad) {
      return;
    }

    if (typeof IntersectionObserver === 'undefined') {
      setShouldLoad(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: '250px 0px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldLoad]);

  return (
    <div ref={containerRef} className="cv-auto-section min-h-48">
      {shouldLoad ? (
        <CourseReviewsSection courseSlug={courseSlug} />
      ) : (
        <div className="h-48 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 dark:border-zinc-800/80 dark:bg-zinc-900/40" />
      )}
    </div>
  );
}
