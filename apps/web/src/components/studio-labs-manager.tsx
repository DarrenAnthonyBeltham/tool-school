'use client';

import type { LabSubmissionStatus } from '@tool-school/shared';
import {
  Badge,
  Button,
  Card,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea
} from '@tool-school/ui';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FlaskConical,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  XCircle
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import type {
  StudioChapterRecord,
  StudioLabRecord,
  StudioLabsResponse,
  StudioLabSubmissionRecord
} from '@/lib/api-types';
import { formatDate } from '@/lib/format';

function slugifyLabTitle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function StudioLabsManager({
  courseId,
  chapters
}: {
  courseId: string;
  chapters: StudioChapterRecord[];
}) {
  const [subTab, setSubTab] = useState<'builder' | 'queue'>('builder');
  const [labs, setLabs] = useState<StudioLabRecord[]>([]);
  const [funnel, setFunnel] = useState<StudioLabsResponse['funnel']>({
    enrolledCount: 0,
    totalLabs: 0,
    pendingReviewCount: 0,
    passedCount: 0,
    needsRevisionCount: 0,
    totalSubmissions: 0
  });
  const [submissions, setSubmissions] = useState<StudioLabSubmissionRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | LabSubmissionStatus>('SUBMITTED');
  const [queueOffset, setQueueOffset] = useState(0);
  const [queueTotal, setQueueTotal] = useState(0);
  const [queueHasMore, setQueueHasMore] = useState(false);
  const queuePageSize = 15;
  const [selectedLabId, setSelectedLabId] = useState<string | 'NEW'>('NEW');
  const [isLoading, setIsLoading] = useState(true);
  const [precheckingId, setPrecheckingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [summary, setSummary] = useState('');
  const [instructionsMd, setInstructionsMd] = useState('');
  const [starterRepoUrl, setStarterRepoUrl] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('45');
  const [checklistText, setChecklistText] = useState('');

  const populateForm = useCallback((lab: StudioLabRecord | null) => {
    if (!lab) {
      setSelectedLabId('NEW');
      setTitle('');
      setSlug('');
      setSummary('');
      setInstructionsMd('');
      setStarterRepoUrl('');
      setChapterId('');
      setEstimatedMinutes('45');
      setChecklistText('');
      return;
    }
    setSelectedLabId(lab.id);
    setTitle(lab.title);
    setSlug(lab.slug);
    setSummary(lab.summary);
    setInstructionsMd(lab.instructionsMd);
    setStarterRepoUrl(lab.starterRepoUrl ?? '');
    setChapterId(lab.chapterId ?? '');
    setEstimatedMinutes(String(lab.estimatedMinutes));
    setChecklistText(lab.deliverableChecklist.join('\n'));
  }, []);

  const loadStudioLabsData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const params = new URLSearchParams({
        limit: String(queuePageSize),
        offset: String(queueOffset)
      });
      if (statusFilter !== 'ALL') {
        params.set('status', statusFilter);
      }
      const [labsRes, subsRes] = await Promise.all([
        apiClientFetch<StudioLabsResponse>(`/api/studio/courses/${courseId}/labs`),
        apiClientFetch<{
          submissions: StudioLabSubmissionRecord[];
          pagination?: { total: number; hasMore: boolean };
        }>(`/api/studio/courses/${courseId}/lab-submissions?${params.toString()}`)
      ]);
      setLabs(labsRes.labs);
      setFunnel(labsRes.funnel);
      setSubmissions(subsRes.submissions);
      setQueueTotal(subsRes.pagination?.total ?? subsRes.submissions.length);
      setQueueHasMore(Boolean(subsRes.pagination?.hasMore));
      setFeedbackDrafts((prev) => {
        const next = { ...prev };
        for (const item of subsRes.submissions) {
          if (next[item.id] === undefined) {
            next[item.id] = item.reviewerFeedback ?? '';
          }
        }
        return next;
      });
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError
          ? error.message
          : 'Failed to load labs and submissions.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [courseId, statusFilter, queueOffset]);

  useEffect(() => {
    void loadStudioLabsData();
  }, [loadStudioLabsData]);

  async function handleSaveLab() {
    setIsSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);

    const deliverableChecklist = checklistText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const payload = {
      title: title.trim(),
      slug: (slug.trim() || slugifyLabTitle(title)).toLowerCase(),
      summary: summary.trim(),
      instructionsMd: instructionsMd.trim(),
      starterRepoUrl: starterRepoUrl.trim() || null,
      chapterId: chapterId || null,
      estimatedMinutes: Number(estimatedMinutes) || 45,
      deliverableChecklist
    };

    try {
      if (selectedLabId === 'NEW') {
        const created = await apiClientFetch<{ lab: StudioLabRecord }>(
          `/api/studio/courses/${courseId}/labs`,
          {
            method: 'POST',
            body: JSON.stringify(payload)
          }
        );
        setStatusMessage(`Created hands-on lab "${created.lab.title}".`);
        populateForm(created.lab);
      } else {
        const updated = await apiClientFetch<{ lab: StudioLabRecord }>(
          `/api/studio/courses/${courseId}/labs/${selectedLabId}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload)
          }
        );
        setStatusMessage(`Saved updates to "${updated.lab.title}".`);
        populateForm(updated.lab);
      }
      await loadStudioLabsData();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Failed to save lab.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteLab(labId: string) {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await apiClientFetch(`/api/studio/courses/${courseId}/labs/${labId}`, {
        method: 'DELETE'
      });
      if (selectedLabId === labId) {
        populateForm(null);
      }
      setStatusMessage('Hands-on lab deleted.');
      await loadStudioLabsData();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Failed to delete lab.'
      );
    }
  }

  async function handleReorderLab(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= labs.length) {
      return;
    }

    const next = [...labs];
    const [moved] = next.splice(index, 1);
    if (!moved) {
      return;
    }
    next.splice(target, 0, moved);
    setLabs(next);

    try {
      await apiClientFetch(`/api/studio/courses/${courseId}/labs/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({ labIds: next.map((item) => item.id) })
      });
      await loadStudioLabsData();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Failed to reorder labs.'
      );
      await loadStudioLabsData();
    }
  }

  async function handleReviewSubmission(
    submissionId: string,
    status: 'PASSED' | 'NEEDS_REVISION'
  ) {
    setReviewingId(submissionId);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await apiClientFetch(
        `/api/studio/courses/${courseId}/lab-submissions/${submissionId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            reviewerFeedback: feedbackDrafts[submissionId]?.trim() || ''
          })
        }
      );
      setStatusMessage(
        status === 'PASSED'
          ? 'Submission approved as PASSED and learner notified.'
          : 'Revision requested and feedback sent to learner.'
      );
      await loadStudioLabsData();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Failed to submit review decision.'
      );
    } finally {
      setReviewingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Active Learners
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            {funnel.enrolledCount}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Published Labs
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            {funnel.totalLabs}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Pending Review
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-600 dark:text-amber-400">
            {funnel.pendingReviewCount}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Verified Passed
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {funnel.passedCount}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-rose-600 dark:text-rose-400">
            Needs Revision
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-rose-600 dark:text-rose-400">
            {funnel.needsRevisionCount}
          </p>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => setSubTab('builder')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              subTab === 'builder'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Lab Builder ({labs.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('queue')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              subTab === 'queue'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            Submission Review Queue
            {funnel.pendingReviewCount > 0 && (
              <Badge variant="warning">{funnel.pendingReviewCount}</Badge>
            )}
          </button>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadStudioLabsData()}
          disabled={isLoading}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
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

      {subTab === 'builder' ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <aside className="lg:col-span-4">
            <Card className="flex flex-col gap-3 p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Hands-On Labs ({labs.length})
                </h2>
                <Button size="sm" variant="outline" onClick={() => populateForm(null)}>
                  <Plus className="h-3.5 w-3.5" />
                  New Lab
                </Button>
              </div>

              {labs.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500">
                  No labs yet. Create a hands-on lab with deliverables learners must ship before earning their certificate.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {labs.map((lab, idx) => (
                    <div
                      key={lab.id}
                      className={`rounded-lg border p-3 transition-colors ${
                        selectedLabId === lab.id
                          ? 'border-indigo-500 bg-indigo-50/40 dark:border-indigo-500/50 dark:bg-indigo-500/10'
                          : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => populateForm(lab)}
                        className="w-full text-left"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-zinc-400">
                            Lab {String(lab.position).padStart(2, '0')} · ~{lab.estimatedMinutes} min
                          </span>
                          <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                            {lab.submissionCounts?.passed ?? 0} passed
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {lab.title}
                        </p>
                        <p className="mt-1 line-clamp-2 text-[11px] text-zinc-500">
                          {lab.summary}
                        </p>
                      </button>

                      <div className="mt-2.5 flex items-center justify-between border-t border-zinc-100 pt-2 dark:border-zinc-800">
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={idx === 0}
                            onClick={() => void handleReorderLab(idx, -1)}
                            aria-label={`Move ${lab.title} up`}
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={idx === labs.length - 1}
                            onClick={() => void handleReorderLab(idx, 1)}
                            aria-label={`Move ${lab.title} down`}
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleDeleteLab(lab.id)}
                          aria-label={`Delete ${lab.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </aside>

          <section className="lg:col-span-8">
            <Card className="flex flex-col gap-4 p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {selectedLabId === 'NEW' ? 'Create Hands-On Lab' : 'Edit Hands-On Lab'}
                </h2>
                <Button size="sm" onClick={() => void handleSaveLab()} disabled={isSaving}>
                  <Save className="h-3.5 w-3.5" />
                  {isSaving
                    ? 'Saving...'
                    : selectedLabId === 'NEW'
                      ? 'Create Lab'
                      : 'Save Changes'}
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Lab Title
                  <Input
                    value={title}
                    onChange={(event) => {
                      const next = event.target.value;
                      setTitle(next);
                      if (selectedLabId === 'NEW') {
                        setSlug(slugifyLabTitle(next));
                      }
                    }}
                    placeholder="Build Idempotent Checkout Webhook Handler"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Slug
                  <Input
                    value={slug}
                    onChange={(event) => setSlug(event.target.value)}
                    placeholder="idempotent-checkout-webhook"
                    className="font-mono text-xs"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <span>Linked Chapter (Optional)</span>
                  <Select
                    value={chapterId || '__none__'}
                    onValueChange={(value) => setChapterId(value === '__none__' ? '' : value)}
                  >
                    <SelectTrigger aria-label="Linked Chapter" className="text-xs">
                      <SelectValue placeholder="Course-level capstone" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Course-level capstone</SelectItem>
                      {chapters.map((chapter) => (
                        <SelectItem key={chapter.id} value={chapter.id}>
                          {String(chapter.position).padStart(2, '0')}. {chapter.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Estimated Minutes
                  <Input
                    type="number"
                    min={10}
                    max={600}
                    value={estimatedMinutes}
                    onChange={(event) => setEstimatedMinutes(event.target.value)}
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Starter Repo URL (Optional)
                  <Input
                    type="url"
                    value={starterRepoUrl}
                    onChange={(event) => setStarterRepoUrl(event.target.value)}
                    placeholder="https://github.com/org/starter-kit"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Summary
                <Textarea
                  value={summary}
                  onChange={(event) => setSummary(event.target.value)}
                  rows={2}
                  placeholder="Describe the production engineering deliverable learners will ship in this lab..."
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Deliverable Checklist (one item per line, 2–10 items)
                <Textarea
                  value={checklistText}
                  onChange={(event) => setChecklistText(event.target.value)}
                  rows={4}
                  placeholder={
                    'Verify HMAC signature before parsing webhook payload\nStore processed event IDs with a unique DB constraint\nAdd automated integration test covering duplicate delivery'
                  }
                  className="font-mono text-xs"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Lab Instructions (Markdown)
                <Textarea
                  value={instructionsMd}
                  onChange={(event) => setInstructionsMd(event.target.value)}
                  rows={8}
                  placeholder="## Objective\n\nImplement the starter repository requirements..."
                  className="font-mono text-xs"
                />
              </label>
            </Card>
          </section>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['SUBMITTED', 'NEEDS_REVISION', 'PASSED', 'ALL'] as const).map((status) => (
              <Button
                key={status}
                size="sm"
                variant={statusFilter === status ? 'primary' : 'outline'}
                onClick={() => {
                  setQueueOffset(0);
                  setStatusFilter(status);
                }}
              >
                {status === 'ALL'
                  ? 'All Submissions'
                  : status === 'SUBMITTED'
                    ? 'Pending Review'
                    : status === 'NEEDS_REVISION'
                      ? 'Needs Revision'
                      : 'Verified Passed'}
              </Button>
            ))}
          </div>

          {submissions.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                No lab submissions match this filter yet.
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                When learners submit repositories for your hands-on labs, they appear here for creator verification.
              </p>
            </Card>
          ) : (
            <div className="flex flex-col gap-4">
              {submissions.map((item) => (
                <Card key={item.id} className="flex flex-col gap-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={
                            item.status === 'PASSED'
                              ? 'success'
                              : item.status === 'NEEDS_REVISION'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {item.status === 'SUBMITTED'
                            ? 'Pending Review'
                            : item.status === 'PASSED'
                              ? 'Verified Passed'
                              : 'Needs Revision'}
                        </Badge>
                        <span className="font-mono text-xs text-zinc-500">
                          Lab {String(item.labPosition).padStart(2, '0')} · {item.labTitle}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {item.studentName}{' '}
                        <span className="font-normal text-zinc-500">({item.studentEmail})</span>
                      </h3>
                      <p className="text-xs text-zinc-500">
                        Submitted {formatDate(item.submittedAt)}
                        {item.reviewedAt ? ` · Last reviewed ${formatDate(item.reviewedAt)}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={precheckingId === item.id}
                        onClick={async () => {
                          setPrecheckingId(item.id);
                          try {
                            const res = await apiClientFetch<{
                              precheck: NonNullable<StudioLabSubmissionRecord['precheckJson']>;
                            }>(
                              `/api/studio/courses/${courseId}/lab-submissions/${item.id}/precheck`,
                              { method: 'POST' }
                            );
                            setSubmissions((prev) =>
                              prev.map((sub) =>
                                sub.id === item.id
                                  ? { ...sub, precheckJson: res.precheck }
                                  : sub
                              )
                            );
                          } catch {
                            void 0;
                          } finally {
                            setPrecheckingId(null);
                          }
                        }}
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${precheckingId === item.id ? 'animate-spin' : ''}`}
                        />
                        {item.precheckJson ? 'Re-check Repo' : 'Run Pre-check'}
                      </Button>
                      <Button variant="outline" size="sm" asChild>
                        <a href={item.repoUrl} target="_blank" rel="noreferrer">
                          <ExternalLink className="h-3.5 w-3.5" />
                          Inspect Repo
                        </a>
                      </Button>
                      {item.liveUrl && (
                        <Button variant="outline" size="sm" asChild>
                          <a href={item.liveUrl} target="_blank" rel="noreferrer">
                            <ExternalLink className="h-3.5 w-3.5" />
                            Live Demo
                          </a>
                        </Button>
                      )}
                    </div>
                  </div>

                  {item.precheckJson && (
                    <div className="rounded-lg border border-indigo-200/70 bg-indigo-50/40 p-3 text-xs dark:border-indigo-500/20 dark:bg-indigo-500/5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-indigo-800 dark:text-indigo-300">
                          Automated Repo Pre-check
                        </span>
                        <Badge
                          variant={
                            item.precheckJson.recommendedVerdict === 'LOOKS_GOOD'
                              ? 'success'
                              : item.precheckJson.recommendedVerdict === 'UNREACHABLE'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {item.precheckJson.recommendedVerdict.replace('_', ' ')}
                        </Badge>
                      </div>
                      <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-zinc-700 dark:text-zinc-300">
                        {item.precheckJson.signals.map((sig, idx) => (
                          <li key={idx}>{sig}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      Learner Implementation Notes
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-xs text-zinc-700 dark:text-zinc-300">
                      {item.notes}
                    </p>
                    <p className="mt-2 font-mono text-[11px] text-zinc-500">
                      Checklist self-checked: {item.checkedItems.length}/{item.deliverableChecklist.length} items
                    </p>
                  </div>

                  <div className="flex flex-col gap-2">
                    <label className="flex flex-col gap-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Creator Review Feedback
                      <Textarea
                        rows={2}
                        value={feedbackDrafts[item.id] ?? ''}
                        onChange={(event) =>
                          setFeedbackDrafts((prev) => ({
                            ...prev,
                            [item.id]: event.target.value
                          }))
                        }
                        placeholder="Share specific code review notes (required when requesting revision)..."
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        disabled={reviewingId === item.id}
                        onClick={() => void handleReviewSubmission(item.id, 'PASSED')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve & Verify Passed
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={reviewingId === item.id}
                        onClick={() =>
                          void handleReviewSubmission(item.id, 'NEEDS_REVISION')
                        }
                      >
                        <XCircle className="h-3.5 w-3.5 text-rose-500" />
                        Request Revision
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}

              {queueTotal > queuePageSize && (
                <div className="flex items-center justify-between pt-2">
                  <span className="font-mono text-xs text-zinc-500">
                    Showing {queueOffset + 1}–{Math.min(queueOffset + submissions.length, queueTotal)} of {queueTotal}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={queueOffset === 0}
                      onClick={() => setQueueOffset((prev) => Math.max(0, prev - queuePageSize))}
                    >
                      Previous
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!queueHasMore}
                      onClick={() => setQueueOffset((prev) => prev + queuePageSize)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
