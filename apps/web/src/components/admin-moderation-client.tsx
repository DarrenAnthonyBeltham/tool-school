'use client';

import type { LabSubmissionStatus } from '@tool-school/shared';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea
} from '@tool-school/ui';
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
  Tag,
  Users,
  XCircle
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import { formatDate, formatIdr } from '@/lib/format';
import { AdminOpsExtraPanels } from './admin-ops-extra-panels';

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

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: 'STUDENT' | 'CREATOR' | 'ADMIN';
  planTier: string;
  createdAt: string;
}

interface AdminPromoRow {
  id: string;
  code: string;
  discountType: 'PERCENT' | 'FIXED_IDR';
  discountValue: number;
  maxUses: number | null;
  usedCount: number;
  minAmountIdr: number;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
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
  const [tab, setTab] = useState<'labs' | 'reviews' | 'funnel' | 'users' | 'promos'>('labs');
  const [labs, setLabs] = useState<ModerationLabItem[]>([]);
  const [reviews, setReviews] = useState<ModerationReviewItem[]>([]);
  const [funnel, setFunnel] = useState<FunnelResponse | null>(null);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [promosList, setPromosList] = useState<AdminPromoRow[]>([]);
  const [promoCodeDraft, setPromoCodeDraft] = useState('');
  const [promoTypeDraft, setPromoTypeDraft] = useState<'PERCENT' | 'FIXED_IDR'>('PERCENT');
  const [promoValueDraft, setPromoValueDraft] = useState('20');
  const [promoMaxUsesDraft, setPromoMaxUsesDraft] = useState('');
  const [showAllPending, setShowAllPending] = useState(true);
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [extraRefreshTick, setExtraRefreshTick] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadAll = useCallback(
    async (options?: { refreshExtras?: boolean }) => {
      setLoading(true);
      setErrorMessage(null);
      if (options?.refreshExtras) {
        setExtraRefreshTick((prev) => prev + 1);
      }
      try {
        const [labsRes, reviewsRes, funnelRes, usersRes, promosRes] = await Promise.all([
          apiClientFetch<{ items: ModerationLabItem[] }>(
            `/api/admin/moderation/labs?allPending=${showAllPending ? 'true' : 'false'}`
          ),
          apiClientFetch<{ items: ModerationReviewItem[] }>('/api/admin/moderation/reviews'),
          apiClientFetch<FunnelResponse>('/api/admin/analytics/funnel?days=30'),
          apiClientFetch<{ items: AdminUserRow[] }>('/api/admin/users'),
          apiClientFetch<{ items: AdminPromoRow[] }>('/api/admin/promos')
        ]);
        setLabs(labsRes.items);
        setReviews(reviewsRes.items);
        setFunnel(funnelRes);
        setUsersList(usersRes.items);
        setPromosList(promosRes.items);
      } catch (error) {
        setErrorMessage(
          error instanceof ClientApiError
            ? error.message
            : 'Unable to load admin moderation queue.'
        );
      } finally {
        setLoading(false);
      }
    },
    [showAllPending]
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const userSearchMountedRef = useRef(false);
  useEffect(() => {
    if (!userSearchMountedRef.current) {
      userSearchMountedRef.current = true;
      return;
    }
    const trimmed = userSearch.trim();
    const timer = window.setTimeout(() => {
      void apiClientFetch<{ items: AdminUserRow[] }>(
        `/api/admin/users${trimmed ? `?q=${encodeURIComponent(trimmed)}` : ''}`
      )
        .then((res) => setUsersList(res.items))
        .catch(() => undefined);
    }, trimmed ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [userSearch]);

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

  async function handleUpdateUserRole(
    userId: string,
    role: 'STUDENT' | 'CREATOR' | 'ADMIN'
  ) {
    setBusyId(userId);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await apiClientFetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role })
      });
      setStatusMessage(`Updated user role to ${role}.`);
      await loadAll();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to update user role.'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreatePromo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);
    const parsedVal = Number(promoValueDraft);
    const parsedMax = promoMaxUsesDraft.trim() ? Number(promoMaxUsesDraft) : null;
    try {
      await apiClientFetch('/api/admin/promos', {
        method: 'POST',
        body: JSON.stringify({
          code: promoCodeDraft.trim().toUpperCase(),
          discountType: promoTypeDraft,
          discountValue: parsedVal,
          maxUses: parsedMax
        })
      });
      setPromoCodeDraft('');
      setPromoMaxUsesDraft('');
      setStatusMessage('Promo code created.');
      await loadAll();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to create promo code.'
      );
    }
  }

  async function handleTogglePromo(promoId: string, isActive: boolean) {
    setBusyId(promoId);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await apiClientFetch(`/api/admin/promos/${promoId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive })
      });
      setStatusMessage(isActive ? 'Promo code activated.' : 'Promo code deactivated.');
      await loadAll();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to update promo code.'
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex max-w-full flex-nowrap items-center gap-0.5 overflow-x-auto rounded-lg border border-black/10 bg-[#f2efe9] p-1 no-scrollbar dark:border-white/10 dark:bg-[#101113]">
          <button
            type="button"
            onClick={() => setTab('labs')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'labs'
                ? 'bg-[#fdfcf9] text-[#1a1917] shadow-2xs dark:bg-[#24262b] dark:text-[#eceae4]'
                : 'text-[#57534e] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:text-[#eceae4]'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.5} />
            Lab SLA &amp; Appeals ({labs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('reviews')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'reviews'
                ? 'bg-[#fdfcf9] text-[#1a1917] shadow-2xs dark:bg-[#24262b] dark:text-[#eceae4]'
                : 'text-[#57534e] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:text-[#eceae4]'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} />
            Flagged reviews ({reviews.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('funnel')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'funnel'
                ? 'bg-[#fdfcf9] text-[#1a1917] shadow-2xs dark:bg-[#24262b] dark:text-[#eceae4]'
                : 'text-[#57534e] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:text-[#eceae4]'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" strokeWidth={1.5} />
            30-day funnel
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'users'
                ? 'bg-[#fdfcf9] text-[#1a1917] shadow-2xs dark:bg-[#24262b] dark:text-[#eceae4]'
                : 'text-[#57534e] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:text-[#eceae4]'
            }`}
          >
            <Users className="h-3.5 w-3.5" strokeWidth={1.5} />
            Users &amp; roles ({usersList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('promos')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'promos'
                ? 'bg-[#fdfcf9] text-[#1a1917] shadow-2xs dark:bg-[#24262b] dark:text-[#eceae4]'
                : 'text-[#57534e] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:text-[#eceae4]'
            }`}
          >
            <Tag className="h-3.5 w-3.5" strokeWidth={1.5} />
            Promo codes ({promosList.length})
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
          <Button
            size="sm"
            variant="outline"
            onClick={() => void loadAll({ refreshExtras: true })}
            disabled={loading}
          >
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

      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={userSearch}
              onChange={(event) => setUserSearch(event.target.value)}
              placeholder="Search user by name or email..."
              className="max-w-sm"
            />
          </div>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm tabular-nums">
                <thead className="border-b border-black/10 bg-[#f2efe9] text-xs font-medium text-[#6f6a63] dark:border-white/10 dark:bg-[#101113] dark:text-[#848078]">
                  <tr>
                    <th className="px-4 py-3 font-medium">User</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Plan</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Role</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right font-medium">Assign role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10 dark:divide-white/10">
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#1a1917] dark:text-[#eceae4]">{u.name}</p>
                        <p className="font-mono text-xs text-[#6f6a63] dark:text-[#848078]">{u.email}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge variant="neutral">{u.planTier}</Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge variant={u.role === 'ADMIN' ? 'danger' : u.role === 'CREATOR' ? 'accent' : 'neutral'}>
                          {u.role}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-block w-36 text-left">
                          <Select
                            value={u.role}
                            disabled={busyId === u.id}
                            onValueChange={(value) => {
                              if (
                                (value === 'STUDENT' || value === 'CREATOR' || value === 'ADMIN') &&
                                value !== u.role
                              ) {
                                void handleUpdateUserRole(u.id, value);
                              }
                            }}
                          >
                            <SelectTrigger aria-label={`Role for ${u.name}`} className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="STUDENT">Student</SelectItem>
                              <SelectItem value="CREATOR">Creator</SelectItem>
                              <SelectItem value="ADMIN">Admin</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === 'promos' && (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Create Launch or Cohort Promo Code</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(event) => void handleCreatePromo(event)}
                className="grid gap-3 sm:grid-cols-5"
              >
                <Input
                  required
                  minLength={3}
                  maxLength={32}
                  value={promoCodeDraft}
                  onChange={(event) => setPromoCodeDraft(event.target.value.toUpperCase())}
                  placeholder="LAUNCH20"
                  className="font-mono uppercase"
                />
                <Select
                  value={promoTypeDraft}
                  onValueChange={(value) =>
                    setPromoTypeDraft(value === 'FIXED_IDR' ? 'FIXED_IDR' : 'PERCENT')
                  }
                >
                  <SelectTrigger aria-label="Discount type" className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PERCENT">Percent (%)</SelectItem>
                    <SelectItem value="FIXED_IDR">Fixed (IDR)</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  type="number"
                  required
                  min={1}
                  max={promoTypeDraft === 'PERCENT' ? 90 : 10000000}
                  value={promoValueDraft}
                  onChange={(event) => setPromoValueDraft(event.target.value)}
                  placeholder="Discount value"
                />
                <Input
                  type="number"
                  min={1}
                  value={promoMaxUsesDraft}
                  onChange={(event) => setPromoMaxUsesDraft(event.target.value)}
                  placeholder="Max uses (optional)"
                />
                <Button type="submit">Create Promo</Button>
              </form>
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            {promosList.length === 0 ? (
              <div className="p-6 text-center text-sm text-zinc-500">
                No promo codes created yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm tabular-nums">
                  <thead className="border-b border-black/10 bg-[#f2efe9] text-xs font-medium text-[#6f6a63] dark:border-white/10 dark:bg-[#101113] dark:text-[#848078]">
                    <tr>
                      <th className="whitespace-nowrap px-4 py-3 font-medium">Code</th>
                      <th className="whitespace-nowrap px-4 py-3 font-medium">Discount</th>
                      <th className="whitespace-nowrap px-4 py-3 font-medium">Redemptions</th>
                      <th className="whitespace-nowrap px-4 py-3 font-medium">Status</th>
                      <th className="whitespace-nowrap px-4 py-3 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/10 dark:divide-white/10">
                    {promosList.map((promo) => (
                      <tr key={promo.id}>
                        <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-[#1d4ed8] dark:text-[#60a5fa]">
                          {promo.code}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                          {promo.discountType === 'PERCENT'
                            ? `${promo.discountValue}%`
                            : formatIdr(promo.discountValue)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
                          {promo.usedCount}
                          {promo.maxUses !== null ? ` / ${promo.maxUses}` : ' / ∞'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge variant={promo.isActive ? 'success' : 'neutral'}>
                            {promo.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === promo.id}
                            onClick={() => void handleTogglePromo(promo.id, !promo.isActive)}
                          >
                            {promo.isActive ? 'Disable' : 'Enable'}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      <AdminOpsExtraPanels refreshTick={extraRefreshTick} />
    </div>
  );
}
