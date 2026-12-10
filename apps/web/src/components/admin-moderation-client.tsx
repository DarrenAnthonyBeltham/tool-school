'use client';

import type { LabSubmissionStatus } from '@tool-school/shared';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Textarea } from '@tool-school/ui';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  RefreshCw,
  ShieldAlert,
  XCircle
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import { formatDate } from '@/lib/format';

interface ModerationLabItem {
  id: string;
  labTitle: string;
  courseSlug: string;
  courseTitle: string;
  studentName: string;
  studentEmail: string;
  repoUrl: string;
  liveUrl: string | null;
  notes: string;
  status: LabSubmissionStatus;
  reviewerFeedback: string | null;
  appealReason: string | null;
  appealedAt: string | null;
  submittedAt: string;
  hoursElapsed: number;
  isOverdue: boolean;
}

interface ModerationReviewItem {
  id: string;
  courseSlug: string;
  courseTitle: string;
  authorName: string;
  rating: number;
  headline: string | null;
  body: string;
  reportCount: number;
  isHidden: boolean;
  updatedAt: string;
}

interface FunnelResponse {
  windowDays: number;
  events: Record<string, { count: number; uniqueUsers: number }>;
}

const FUNNEL_ORDER = [
  'pricing_view',
  'free_enroll',
  'chapter_complete',
  'lab_submit',
  'lab_pass',
  'cert_claim',
  'cert_share',
  'checkout_start',
  'paid_convert',
  'referral_signup'
] as const;

export function AdminModerationClient() {
  const [tab, setTab] = useState<'labs' | 'reviews' | 'funnel'>('labs');
  const [labs, setLabs] = useState<ModerationLabItem[]>([]);
  const [reviews, setReviews] = useState<ModerationReviewItem[]>([]);
  const [funnel, setFunnel] = useState<FunnelResponse | null>(null);
  const [showAllPending, setShowAllPending] = useState(true);
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [labsRes, reviewsRes, funnelRes] = await Promise.all([
        apiClientFetch<{ items: ModerationLabItem[] }>(
          `/api/admin/moderation/labs?allPending=${showAllPending ? 'true' : 'false'}`
        ),
        apiClientFetch<{ items: ModerationReviewItem[] }>('/api/admin/moderation/reviews'),
        apiClientFetch<FunnelResponse>('/api/admin/analytics/funnel?days=30')
      ]);
      setLabs(labsRes.items);
      setReviews(reviewsRes.items);
      setFunnel(funnelRes);
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError
          ? error.message
          : 'Unable to load admin moderation queue.'
      );
    } finally {
      setLoading(false);
    }
  }, [showAllPending]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleOverrideLab(
    submissionId: string,
    status: 'PASSED' | 'NEEDS_REVISION'
  ) {
    setBusyId(submissionId);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await apiClientFetch(`/api/admin/moderation/labs/${submissionId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          reviewerFeedback: feedbackDrafts[submissionId]?.trim() || ''
        })
      });
      setStatusMessage(`Admin override applied (${status}) and learner notified.`);
      await loadAll();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Override failed.'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleReviewVisibility(reviewId: string, isHidden: boolean) {
    setBusyId(reviewId);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await apiClientFetch(`/api/admin/moderation/reviews/${reviewId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isHidden })
      });
      setStatusMessage(isHidden ? 'Review hidden from public view.' : 'Review restored.');
      await loadAll();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Moderation update failed.'
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => setTab('labs')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'labs'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Lab SLA &amp; Appeals ({labs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('reviews')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'reviews'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Flagged Reviews ({reviews.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('funnel')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'funnel'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            30-Day Funnel
          </button>
        </div>

        <div className="flex items-center gap-2">
          {tab === 'labs' && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowAllPending((prev) => !prev)}
            >
              {showAllPending ? 'Showing All Pending + Appeals' : 'Showing SLA Breaches + Appeals Only'}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {errorMessage}
        </div>
      )}

      {tab === 'labs' && (
        <div className="space-y-4">
          {labs.length === 0 ? (
            <Card className="p-8 text-center text-sm text-zinc-500">
              No overdue or appealed lab submissions in the queue.
            </Card>
          ) : (
            labs.map((item) => (
              <Card key={item.id} className="space-y-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      {item.isOverdue && (
                        <Badge variant="danger">
                          <Clock className="h-3 w-3" />
                          SLA Breached ({item.hoursElapsed}h)
                        </Badge>
                      )}
                      {item.appealedAt && <Badge variant="warning">Learner Appeal</Badge>}
                      <Badge variant="neutral">{item.status}</Badge>
                      <span className="font-mono text-xs text-zinc-500">
                        {item.courseTitle} · {item.labTitle}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {item.studentName}{' '}
                      <span className="font-normal text-zinc-500">({item.studentEmail})</span>
                    </p>
                    <p className="text-xs text-zinc-500">
                      Submitted {formatDate(item.submittedAt)} ({item.hoursElapsed}h ago)
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" asChild>
                      <a href={item.repoUrl} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" />
                        Repo
                      </a>
                    </Button>
                    {item.liveUrl && (
                      <Button size="sm" variant="outline" asChild>
                        <a href={item.liveUrl} target="_blank" rel="noreferrer">
                          <ExternalLink className="h-3.5 w-3.5" />
                          Demo
                        </a>
                      </Button>
                    )}
                  </div>
                </div>

                {item.appealReason && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    <strong>Learner Appeal Note:</strong> {item.appealReason}
                  </div>
                )}

                <p className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                  {item.notes}
                </p>

                <div className="space-y-2">
                  <Textarea
                    rows={2}
                    value={feedbackDrafts[item.id] ?? ''}
                    onChange={(event) =>
                      setFeedbackDrafts((prev) => ({ ...prev, [item.id]: event.target.value }))
                    }
                    placeholder="Admin override feedback (required for Needs Revision)..."
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={busyId === item.id}
                      onClick={() => void handleOverrideLab(item.id, 'PASSED')}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Admin Approve (PASSED)
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === item.id}
                      onClick={() => void handleOverrideLab(item.id, 'NEEDS_REVISION')}
                    >
                      <XCircle className="h-3.5 w-3.5 text-rose-500" />
                      Request Revision
                    </Button>
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'reviews' && (
        <div className="space-y-3">
          {reviews.length === 0 ? (
            <Card className="p-8 text-center text-sm text-zinc-500">
              No reported or hidden reviews right now.
            </Card>
          ) : (
            reviews.map((review) => (
              <Card key={review.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
                <div className="max-w-2xl space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={review.isHidden ? 'danger' : 'warning'}>
                      {review.isHidden ? 'Hidden' : 'Visible'} · {review.reportCount} report(s)
                    </Badge>
                    <span className="font-mono text-xs text-zinc-500">
                      {review.courseTitle} · {review.rating}/5★
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {review.authorName}
                    {review.headline ? ` — ${review.headline}` : ''}
                  </p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300">{review.body}</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyId === review.id}
                  onClick={() => void handleToggleReviewVisibility(review.id, !review.isHidden)}
                >
                  {review.isHidden ? (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      Restore
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      Hide Review
                    </>
                  )}
                </Button>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'funnel' && funnel && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              First-Party Conversion Funnel (Last {funnel.windowDays} Days)
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {FUNNEL_ORDER.map((eventName) => {
              const stat = funnel.events[eventName] ?? { count: 0, uniqueUsers: 0 };
              return (
                <div
                  key={eventName}
                  className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <p className="font-mono text-[11px] text-zinc-500">{eventName}</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-zinc-900 dark:text-zinc-50">
                    {stat.count}
                  </p>
                  <p className="text-[11px] text-zinc-500">{stat.uniqueUsers} unique</p>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
