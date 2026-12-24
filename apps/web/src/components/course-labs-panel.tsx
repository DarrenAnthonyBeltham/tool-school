'use client';

import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Textarea } from '@tool-school/ui';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitBranch,
  Loader2,
  Lock,
  Wrench
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { trackAnalyticsEvent } from '@/lib/analytics';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import type { CourseLabItem, LabSubmissionRecord } from '@/lib/api-types';
import { MarkdownRenderer } from './markdown-renderer';

export function CourseLabsPanel({
  courseSlug,
  labs,
  hasActiveEnrollment,
  onSubmissionSaved,
  onActiveLabChange
}: {
  courseSlug: string;
  labs: CourseLabItem[];
  hasActiveEnrollment: boolean;
  onSubmissionSaved: (labId: string, submission: LabSubmissionRecord) => void;
  onActiveLabChange?: (labId: string | null) => void;
}) {
  const formPrefix = useId();
  const [selectedLabId, setSelectedLabId] = useState<string | null>(labs[0]?.id ?? null);
  const activeLab = labs.find((item) => item.id === selectedLabId) ?? labs[0] ?? null;
  const activeLabId = activeLab?.id ?? null;
  const labsRef = useRef(labs);
  labsRef.current = labs;

  const [repoUrl, setRepoUrl] = useState(activeLab?.submission?.repoUrl ?? '');
  const [liveUrl, setLiveUrl] = useState(activeLab?.submission?.liveUrl ?? '');
  const [notes, setNotes] = useState(activeLab?.submission?.notes ?? '');
  const [checkedItems, setCheckedItems] = useState<string[]>(
    activeLab?.submission?.checkedItems ?? []
  );
  const [isShowcased, setIsShowcased] = useState(activeLab?.submission?.isShowcased ?? false);
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealReason, setAppealReason] = useState('');
  const [appealing, setAppealing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    onActiveLabChange?.(activeLabId);
  }, [activeLabId, onActiveLabChange]);

  useEffect(() => {
    const matched = labsRef.current.find((item) => item.id === activeLabId) ?? null;
    if (!matched) {
      return;
    }
    setRepoUrl(matched.submission?.repoUrl ?? '');
    setLiveUrl(matched.submission?.liveUrl ?? '');
    setNotes(matched.submission?.notes ?? '');
    setCheckedItems(matched.submission?.checkedItems ?? []);
    setIsShowcased(matched.submission?.isShowcased ?? false);
    setAppealOpen(false);
    setAppealReason('');
    setStatusMessage(null);
    setErrorMessage(null);
  }, [activeLabId]);

  if (labs.length === 0) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-dashed border-zinc-200 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
        <Wrench className="mx-auto h-6 w-6 text-zinc-400" />
        <p className="mt-3 text-sm font-medium text-zinc-900 dark:text-zinc-100">
          No hands-on labs attached to this playbook yet.
        </p>
      </div>
    );
  }

  function toggleChecklistItem(item: string) {
    setCheckedItems((prev) =>
      prev.includes(item) ? prev.filter((entry) => entry !== item) : [...prev, item]
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeLab) {
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const response = await apiClientFetch<{ submission: LabSubmissionRecord }>(
        `/api/labs/${activeLab.id}/submit`,
        {
          method: 'PUT',
          body: JSON.stringify({
            repoUrl: repoUrl.trim(),
            liveUrl: liveUrl.trim(),
            notes: notes.trim(),
            checkedItems,
            isShowcased
          })
        }
      );

      onSubmissionSaved(activeLab.id, response.submission);
      trackAnalyticsEvent({
        eventName: 'lab_submit',
        courseSlug,
        metadata: { labId: activeLab.id, isShowcased }
      });
      setStatusMessage(
        'Submission queued for creator review (48-hour SLA). Once approved as Passed, it counts toward your verifiable certificate.'
      );
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to submit lab.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitAppeal() {
    if (!activeLab?.submission || appealReason.trim().length < 10) {
      return;
    }
    setAppealing(true);
    setErrorMessage(null);
    try {
      const response = await apiClientFetch<{ submission: LabSubmissionRecord }>(
        `/api/labs/submissions/${activeLab.submission.id}/appeal`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: appealReason.trim() })
        }
      );
      onSubmissionSaved(activeLab.id, response.submission);
      setAppealOpen(false);
      setAppealReason('');
      setStatusMessage('Escalated to Tool School Admin Moderation for secondary review.');
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to submit appeal.'
      );
    } finally {
      setAppealing(false);
    }
  }

  const submissionStatus = activeLab?.submission?.status ?? null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {labs.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {labs.map((lab) => {
            const isSelected = lab.id === activeLab?.id;
            const isPassed = lab.submission?.status === 'PASSED';
            return (
              <button
                key={lab.id}
                type="button"
                onClick={() => setSelectedLabId(lab.id)}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:border-indigo-400 dark:bg-indigo-500/15 dark:text-indigo-200'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300'
                }`}
              >
                {isPassed && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                <span>
                  Lab {lab.position}: {lab.title}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {activeLab && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="accent">Hands-On Project #{activeLab.position}</Badge>
                <span className="inline-flex items-center gap-1 font-mono text-xs text-zinc-500">
                  <Clock className="h-3.5 w-3.5" />
                  ~{activeLab.estimatedMinutes} min
                </span>
              </div>

              {submissionStatus && (
                <Badge
                  variant={
                    submissionStatus === 'PASSED'
                      ? 'success'
                      : submissionStatus === 'NEEDS_REVISION'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {submissionStatus === 'PASSED'
                    ? 'Creator Verified'
                    : submissionStatus === 'NEEDS_REVISION'
                      ? 'Revision Requested'
                      : 'Pending Creator Review'}
                </Badge>
              )}
            </div>

            <h2 className="mt-3 text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              {activeLab.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {activeLab.summary}
            </p>

            {activeLab.submission?.reviewerFeedback && (
              <div
                className={`mt-4 rounded-xl border p-3.5 text-xs ${
                  submissionStatus === 'PASSED'
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
                    : 'border-rose-200 bg-rose-50/70 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200'
                }`}
              >
                <p className="flex items-center gap-1.5 font-semibold">
                  {submissionStatus === 'PASSED' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  )}
                  Creator Review Feedback
                </p>
                <p className="mt-1 whitespace-pre-wrap leading-relaxed">
                  {activeLab.submission.reviewerFeedback}
                </p>
              </div>
            )}

            {activeLab.starterRepoUrl && hasActiveEnrollment && (
              <div className="mt-4">
                <Button size="sm" variant="outline" asChild>
                  <a
                    href={activeLab.starterRepoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <GitBranch className="h-3.5 w-3.5" />
                    Open Starter Reference Repo
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </Button>
              </div>
            )}

            {hasActiveEnrollment && activeLab.instructionsMd ? (
              <div className="mt-6 border-t border-zinc-100 pt-5 dark:border-zinc-800">
                <MarkdownRenderer content={activeLab.instructionsMd} />
              </div>
            ) : (
              <div className="mt-6 rounded-xl border border-zinc-200 bg-zinc-50 p-6 text-center dark:border-zinc-800 dark:bg-zinc-950">
                <Lock className="mx-auto h-5 w-5 text-zinc-400" />
                <p className="mt-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Enroll to unlock full lab specs and project submission
                </p>
                <Button size="sm" className="mt-4" asChild>
                  <Link href={`/billing/checkout/${courseSlug}`}>Unlock Course</Link>
                </Button>
              </div>
            )}
          </div>

          {hasActiveEnrollment && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Submit Your Project Deliverable</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={(event) => void handleSubmit(event)} className="space-y-5">
                  <fieldset className="space-y-2.5">
                    <legend className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Self-Check Deliverable List ({checkedItems.length}/
                      {activeLab.deliverableChecklist.length} checked)
                    </legend>
                    <div className="space-y-2">
                      {activeLab.deliverableChecklist.map((item, idx) => {
                        const checkboxId = `${formPrefix}-check-${idx}`;
                        const isChecked = checkedItems.includes(item);
                        return (
                          <div
                            key={item}
                            className="flex items-start gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/60"
                          >
                            <input
                              type="checkbox"
                              id={checkboxId}
                              checked={isChecked}
                              onChange={() => toggleChecklistItem(item)}
                              className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-indigo-600"
                            />
                            <label
                              htmlFor={checkboxId}
                              className="cursor-pointer text-xs leading-relaxed text-zinc-700 dark:text-zinc-300"
                            >
                              {item}
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label
                        htmlFor={`${formPrefix}-repo`}
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        GitHub / Git Repository URL
                      </label>
                      <Input
                        id={`${formPrefix}-repo`}
                        type="url"
                        required
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={repoUrl}
                        onChange={(event) => setRepoUrl(event.target.value)}
                        placeholder="https://github.com/your-handle/your-project"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor={`${formPrefix}-live`}
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Live Demo URL (optional)
                      </label>
                      <Input
                        id={`${formPrefix}-live`}
                        type="url"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={liveUrl}
                        onChange={(event) => setLiveUrl(event.target.value)}
                        placeholder="https://your-demo.vercel.app"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={`${formPrefix}-notes`}
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Architecture &amp; Benchmark Notes
                    </label>
                    <Textarea
                      id={`${formPrefix}-notes`}
                      required
                      minLength={10}
                      rows={3}
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                      placeholder="Describe key trade-offs, test results, or benchmark numbers from your implementation..."
                    />
                  </div>

                  <div className="flex items-start gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/60">
                    <input
                      type="checkbox"
                      id={`${formPrefix}-showcase`}
                      checked={isShowcased}
                      onChange={(event) => setIsShowcased(event.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-indigo-600"
                    />
                    <label
                      htmlFor={`${formPrefix}-showcase`}
                      className="cursor-pointer text-xs leading-relaxed text-zinc-700 dark:text-zinc-300"
                    >
                      Feature my verified project in the public{' '}
                      <Link href="/showcase" className="text-indigo-600 underline dark:text-indigo-400">
                        Proof-of-Work Showcase
                      </Link>{' '}
                      once approved by creator review (opt-in; only your name, lab title, and project links are shown—reviewer notes stay private).
                    </label>
                  </div>

                  <div role="status" aria-live="polite">
                    {statusMessage && (
                      <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                        {statusMessage}
                      </p>
                    )}
                    {errorMessage && (
                      <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                        {errorMessage}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Button type="submit" disabled={submitting}>
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Submitting Project...
                        </>
                      ) : activeLab.submission ? (
                        'Resubmit for Creator Review'
                      ) : (
                        'Submit for Creator Review'
                      )}
                    </Button>

                    {activeLab.submission &&
                      activeLab.submission.status === 'NEEDS_REVISION' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={Boolean(activeLab.submission.appealedAt)}
                          onClick={() => setAppealOpen((prev) => !prev)}
                        >
                          {activeLab.submission.appealedAt
                            ? 'Appeal Submitted to Admin'
                            : 'Dispute Revision? Request Admin Appeal'}
                        </Button>
                      )}

                    {activeLab.submission &&
                      activeLab.submission.status === 'SUBMITTED' && (
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">
                          Reviews waiting over 48 hours automatically escalate to Admin Moderation.
                        </span>
                      )}
                  </div>
                </form>

                {appealOpen &&
                  activeLab.submission &&
                  activeLab.submission.status === 'NEEDS_REVISION' &&
                  !activeLab.submission.appealedAt && (
                    <div className="mt-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
                      <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                        Request Admin Moderation Appeal
                      </p>
                      <Textarea
                        rows={2}
                        minLength={10}
                        value={appealReason}
                        onChange={(event) => setAppealReason(event.target.value)}
                        placeholder="Explain why you are appealing this revision decision to Tool School Admin Moderation..."
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={appealing || appealReason.trim().length < 10}
                        onClick={() => void handleSubmitAppeal()}
                      >
                        {appealing ? 'Submitting Appeal...' : 'Submit Appeal'}
                      </Button>
                    </div>
                  )}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
