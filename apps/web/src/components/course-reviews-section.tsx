'use client';

import { Badge, Button, Card, CardContent, Input, Textarea } from '@tool-school/ui';
import { CheckCircle2, Flag, Loader2, Star, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import type { CourseReviewItem, CourseReviewsResponse } from '@/lib/api-types';

const RATING_OPTIONS = [5, 4, 3, 2, 1] as const;
const REVIEWS_PAGE_SIZE = 10;

function formatReviewDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(new Date(iso));
}

export function CourseReviewsSection({ courseSlug }: { courseSlug: string }) {
  const headingId = useId();
  const headlineInputId = useId();
  const bodyInputId = useId();

  const [data, setData] = useState<CourseReviewsResponse | null>(null);
  const [items, setItems] = useState<CourseReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [headline, setHeadline] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<Record<string, boolean>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoadError(null);
    try {
      const response = await apiClientFetch<CourseReviewsResponse>(
        `/api/reviews/course/${courseSlug}?limit=${REVIEWS_PAGE_SIZE}&offset=0`
      );
      setData(response);
      setItems(response.items);
      if (response.viewerReview) {
        setRating(response.viewerReview.rating);
        setHeadline(response.viewerReview.headline ?? '');
        setBody(response.viewerReview.body);
      }
    } catch {
      setLoadError('Unable to load student reviews right now.');
    } finally {
      setLoading(false);
    }
  }, [courseSlug]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  async function handleLoadMore() {
    if (!data?.pagination?.hasMore || loadingMore) {
      return;
    }
    setLoadingMore(true);
    setLoadError(null);
    try {
      const nextOffset = items.length;
      const response = await apiClientFetch<CourseReviewsResponse>(
        `/api/reviews/course/${courseSlug}?limit=${REVIEWS_PAGE_SIZE}&offset=${nextOffset}`
      );
      setData(response);
      setItems((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const appended = response.items.filter((item) => !seen.has(item.id));
        return [...prev, ...appended];
      });
    } catch {
      setLoadError('Unable to load additional reviews.');
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setStatusMessage(null);
    setSaving(true);

    try {
      await apiClientFetch(`/api/reviews/course/${courseSlug}`, {
        method: 'PUT',
        body: JSON.stringify({
          rating,
          headline: headline.trim(),
          body: body.trim()
        })
      });
      setStatusMessage('Your verified review has been saved.');
      await loadReviews();
    } catch (error) {
      setFormError(
        error instanceof ClientApiError ? error.message : 'Unable to save review.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setFormError(null);
    setStatusMessage(null);
    setDeleting(true);

    try {
      await apiClientFetch(`/api/reviews/course/${courseSlug}`, {
        method: 'DELETE'
      });
      setRating(5);
      setHeadline('');
      setBody('');
      setStatusMessage('Your review has been removed.');
      await loadReviews();
    } catch (error) {
      setFormError(
        error instanceof ClientApiError ? error.message : 'Unable to delete review.'
      );
    } finally {
      setDeleting(false);
    }
  }

  async function handleReportReview(reviewId: string) {
    setReportingId(reviewId);
    setLoadError(null);
    try {
      await apiClientFetch(`/api/reviews/${reviewId}/report`, {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Flagged by community member for moderation review'
        })
      });
      setReportedIds((prev) => ({ ...prev, [reviewId]: true }));
    } catch (error) {
      setLoadError(
        error instanceof ClientApiError
          ? error.message
          : 'Sign in to report a review for moderation.'
      );
    } finally {
      setReportingId(null);
    }
  }

  return (
    <section aria-labelledby={headingId} className="mt-12 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id={headingId}
            className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
          >
            Verified Student Reviews
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Submitted by actively enrolled learners who have completed at least 25% of the playbook.
          </p>
        </div>

        {data && data.summary.reviewCount > 0 && data.summary.averageRating !== null && (
          <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 dark:border-zinc-800 dark:bg-zinc-900">
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
            <span className="font-mono text-sm font-bold text-zinc-900 dark:text-zinc-50">
              {data.summary.averageRating.toFixed(1)}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              ({data.summary.reviewCount}{' '}
              {data.summary.reviewCount === 1 ? 'review' : 'reviews'})
            </span>
          </div>
        )}
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {loadError}
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white p-6 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          Loading reviews...
        </div>
      ) : (
        <>
          {data && data.summary.reviewCount > 0 && (
            <div className="grid gap-4 rounded-xl border border-zinc-200 bg-white p-5 sm:grid-cols-3 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex flex-col justify-center border-b border-zinc-100 pb-4 sm:border-b-0 sm:border-r sm:pb-0 sm:pr-4 dark:border-zinc-800">
                <span className="font-mono text-3xl font-bold text-zinc-900 dark:text-zinc-50">
                  {data.summary.averageRating?.toFixed(1) ?? '0.0'}
                </span>
                <div className="mt-1.5 flex items-center gap-0.5" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={`h-4 w-4 ${
                        star <= Math.round(data.summary.averageRating ?? 0)
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-zinc-300 dark:text-zinc-700'
                      }`}
                    />
                  ))}
                </div>
                <span className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Based on {data.summary.reviewCount} enrolled{' '}
                  {data.summary.reviewCount === 1 ? 'learner' : 'learners'}
                </span>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                {RATING_OPTIONS.map((star) => {
                  const key = String(star) as '1' | '2' | '3' | '4' | '5';
                  const count = data.summary.distribution[key] ?? 0;
                  const pct =
                    data.summary.reviewCount === 0
                      ? 0
                      : Math.round((count / data.summary.reviewCount) * 100);
                  return (
                    <div key={star} className="flex items-center gap-2.5 text-xs">
                      <span className="w-10 font-mono text-zinc-600 dark:text-zinc-400">
                        {star} ★
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-amber-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-8 text-right font-mono text-zinc-500">{count}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {data &&
            !data.canReview &&
            data.reviewEligibility?.reason &&
            data.reviewEligibility.requiredChapters > 0 && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                {data.reviewEligibility.reason}
              </div>
            )}

          {data?.canReview && (
            <Card>
              <CardContent className="p-5">
                <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                      {data.viewerReview ? 'Update your verified review' : 'Leave a verified review'}
                    </h3>
                    {data.viewerReview && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={deleting}
                        onClick={() => void handleDelete()}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </Button>
                    )}
                  </div>

                  <fieldset className="space-y-2">
                    <legend className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Your Rating
                    </legend>
                    <div className="flex flex-wrap items-center gap-2">
                      {[1, 2, 3, 4, 5].map((value) => {
                        const inputId = `${headingId}-star-${value}`;
                        const active = value <= rating;
                        return (
                          <div key={value} className="relative">
                            <input
                              type="radio"
                              id={inputId}
                              name="course-rating"
                              value={value}
                              checked={rating === value}
                              onChange={() => setRating(value)}
                              className="sr-only"
                            />
                            <label
                              htmlFor={inputId}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                rating === value
                                  ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500/50 dark:bg-amber-500/15 dark:text-amber-200'
                                  : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
                              }`}
                            >
                              <Star
                                className={`h-3.5 w-3.5 ${
                                  active ? 'fill-amber-400 text-amber-400' : 'text-zinc-300'
                                }`}
                                aria-hidden="true"
                              />
                              {value}
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div className="space-y-1">
                    <label
                      htmlFor={headlineInputId}
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Headline (optional)
                    </label>
                    <Input
                      id={headlineInputId}
                      name="headline"
                      maxLength={120}
                      value={headline}
                      onChange={(event) => setHeadline(event.target.value)}
                      placeholder="Summarize what stood out for you..."
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={bodyInputId}
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Your Review
                    </label>
                    <Textarea
                      id={bodyInputId}
                      name="body"
                      required
                      minLength={15}
                      maxLength={2000}
                      rows={3}
                      value={body}
                      onChange={(event) => setBody(event.target.value)}
                      placeholder="What did you build or ship after taking this playbook?"
                    />
                  </div>

                  <div role="status" aria-live="polite">
                    {statusMessage && (
                      <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        {statusMessage}
                      </p>
                    )}
                    {formError && (
                      <p className="text-xs font-medium text-rose-700 dark:text-rose-400">
                        {formError}
                      </p>
                    )}
                  </div>

                  <Button type="submit" size="sm" disabled={saving}>
                    {saving ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Saving...
                      </>
                    ) : data.viewerReview ? (
                      'Update Review'
                    ) : (
                      'Publish Verified Review'
                    )}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {data && items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              No reviews yet. Be the first enrolled learner to share your outcome.
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((review) => (
                <article
                  key={review.id}
                  className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                        {review.authorName}
                      </span>
                      {review.verifiedEnrollment ? (
                        <Badge variant="success">
                          <CheckCircle2 className="h-3 w-3" />
                          Verified Active Enrollment
                        </Badge>
                      ) : (
                        <Badge variant="neutral">Past Enrollment</Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                        {formatReviewDate(review.updatedAt)}
                      </span>
                      {!review.isMine && (
                        <button
                          type="button"
                          disabled={reportingId === review.id || Boolean(reportedIds[review.id])}
                          onClick={() => void handleReportReview(review.id)}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-50 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                          aria-label={`Report review by ${review.authorName}`}
                        >
                          <Flag className="h-3 w-3" />
                          {reportedIds[review.id] ? 'Reported' : 'Report'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    className="mt-2 flex items-center gap-0.5"
                    aria-label={`Rated ${review.rating} out of 5 stars`}
                  >
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`h-3.5 w-3.5 ${
                          star <= review.rating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-zinc-300 dark:text-zinc-700'
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                  </div>

                  {review.headline && (
                    <h3 className="mt-2 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                      {review.headline}
                    </h3>
                  )}
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                    {review.body}
                  </p>
                </article>
              ))}

              {data?.pagination?.hasMore && (
                <div className="pt-2 text-center">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={loadingMore}
                    onClick={() => void handleLoadMore()}
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Loading...
                      </>
                    ) : (
                      'Load More Reviews'
                    )}
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
