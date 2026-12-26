'use client';

import type {
  ChatPageContext,
  ChatQuizStatus,
  ChatSourceCitation,
  QuizDifficulty
} from '@tool-school/shared';
import { Badge, Button, Progress } from '@tool-school/ui';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Code2,
  FileDown,
  Layers,
  Loader2,
  Lock,
  PanelLeft,
  Sparkles,
  Wrench,
  X
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { trackAnalyticsEvent } from '@/lib/analytics';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import type {
  CertificateSummary,
  CourseLabItem,
  LabSubmissionRecord,
  LearnChapterItem,
  LearnWorkspaceResponse
} from '@/lib/api-types';
import { formatIdr } from '@/lib/format';
import {
  ARCHITECTURE_VISIBLE_NODE_IDS,
  SYSTEM_ARCHITECTURE_MODULE_ID
} from './interactive-architecture-panel';
import { MarkdownRenderer } from './markdown-renderer';

const InteractiveArchitecturePanel = dynamic(
  () =>
    import('./interactive-architecture-panel').then((mod) => ({
      default: mod.InteractiveArchitecturePanel
    })),
  { ssr: false }
);

const InteractiveCodeSandbox = dynamic(
  () =>
    import('./interactive-code-sandbox').then((mod) => ({
      default: mod.InteractiveCodeSandbox
    })),
  { ssr: false }
);

const AiTutorDrawer = dynamic(
  () => import('./ai-tutor-drawer').then((mod) => ({ default: mod.AiTutorDrawer })),
  {
    ssr: false,
    loading: () => (
      <div className="hidden w-96 shrink-0 border-l border-zinc-200 bg-white lg:block dark:border-zinc-800 dark:bg-zinc-950" />
    )
  }
);

const AutoQuizDialog = dynamic(
  () => import('./auto-quiz-dialog').then((mod) => ({ default: mod.AutoQuizDialog })),
  { ssr: false }
);

const ChapterSummaryDialog = dynamic(
  () =>
    import('./chapter-summary-dialog').then((mod) => ({
      default: mod.ChapterSummaryDialog
    })),
  { ssr: false }
);

const ChapterNotesPanel = dynamic(
  () =>
    import('./chapter-notes-panel').then((mod) => ({
      default: mod.ChapterNotesPanel
    })),
  { ssr: false }
);

const ChapterDiscussionSection = dynamic(
  () =>
    import('./chapter-discussion-section').then((mod) => ({
      default: mod.ChapterDiscussionSection
    })),
  { ssr: false }
);

const CourseLabsPanel = dynamic(
  () =>
    import('./course-labs-panel').then((mod) => ({
      default: mod.CourseLabsPanel
    })),
  {
    ssr: false,
    loading: () => (
      <div className="mx-auto max-w-4xl animate-pulse space-y-4">
        <div className="h-8 w-56 rounded-lg bg-zinc-200/80 dark:bg-zinc-800" />
        <div className="h-64 rounded-2xl bg-zinc-100 dark:bg-zinc-900" />
      </div>
    )
  }
);

export function LearningSpaceClient({
  workspace,
  initialChapterSlug,
  initialView = 'chapters',
  isAuthenticated
}: {
  workspace: LearnWorkspaceResponse;
  initialChapterSlug?: string;
  initialView?: 'chapters' | 'labs';
  isAuthenticated: boolean;
}) {
  const readerTopRef = useRef<HTMLDivElement | null>(null);
  const [chapters, setChapters] = useState<LearnChapterItem[]>(workspace.chapters);
  const [labs, setLabs] = useState<CourseLabItem[]>(workspace.labs ?? []);
  const [certificate, setCertificate] = useState<CertificateSummary | null>(
    workspace.certificate ?? null
  );
  const [activeView, setActiveView] = useState<'chapters' | 'labs'>(
    initialView === 'labs' && (workspace.labs?.length ?? 0) > 0 ? 'labs' : 'chapters'
  );
  const [claimingCert, setClaimingCert] = useState(false);
  const [claimIsPublic, setClaimIsPublic] = useState(true);

  const initialSelected =
    chapters.find((item) => item.slug === initialChapterSlug) ?? chapters[0] ?? null;

  const [activeChapterId, setActiveChapterId] = useState<string | null>(
    initialSelected?.id ?? null
  );
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isTutorOpen, setIsTutorOpen] = useState(false);
  const [highlightedChapterId, setHighlightedChapterId] = useState<string | null>(null);
  const [isUpdatingProgress, setIsUpdatingProgress] = useState(false);
  const [isTogglingBookmark, setIsTogglingBookmark] = useState(false);
  const [showBookmarkedOnly, setShowBookmarkedOnly] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedSnippet, setSelectedSnippet] = useState<string | null>(null);
  const [pendingTutorPrompt, setPendingTutorPrompt] = useState<string | null>(null);
  const [activeLabId, setActiveLabId] = useState<string | null>(workspace.labs?.[0]?.id ?? null);
  const [showArchMap, setShowArchMap] = useState(false);
  const [showSandbox, setShowSandbox] = useState(false);
  const [activeArchNodeId, setActiveArchNodeId] = useState<string | null>(null);
  const [quizContext, setQuizContext] = useState<{
    open: boolean;
    status: ChatQuizStatus | null;
    difficulty: QuizDifficulty;
    activeQuestionHeading: string | null;
  }>({
    open: false,
    status: null,
    difficulty: 'STANDARD',
    activeQuestionHeading: null
  });

  useEffect(() => {
    if (window.innerWidth >= 1024) {
      setIsSidebarOpen(true);
      setIsTutorOpen(true);
    }
  }, []);

  const activeChapterIndex = chapters.findIndex((item) => item.id === activeChapterId);
  const activeChapter = activeChapterIndex >= 0 ? (chapters[activeChapterIndex] ?? null) : null;

  const pageContext = useMemo<ChatPageContext>(
    () => ({
      mode: quizContext.open
        ? 'quiz'
        : showArchMap
          ? 'architecture_3d'
          : activeView === 'labs'
            ? 'lab'
            : 'chapter',
      courseId: workspace.course.id,
      chapterId: activeChapter?.id ?? null,
      chapterSlug: activeChapter?.slug,
      ...(showArchMap
        ? {
            moduleId: SYSTEM_ARCHITECTURE_MODULE_ID,
            visibleNodeIds: ARCHITECTURE_VISIBLE_NODE_IDS,
            ...(activeArchNodeId ? { activeNodeId: activeArchNodeId } : {})
          }
        : {}),
      ...(activeView === 'labs' && activeLabId ? { labId: activeLabId } : {}),
      ...(quizContext.open && quizContext.status
        ? {
            quizStatus: quizContext.status,
            quizDifficulty: quizContext.difficulty,
            ...(quizContext.activeQuestionHeading
              ? { activeQuestionHeading: quizContext.activeQuestionHeading }
              : {})
          }
        : {}),
      ...(selectedSnippet ? { selectedSnippet } : {})
    }),
    [
      activeArchNodeId,
      activeChapter?.id,
      activeChapter?.slug,
      activeLabId,
      activeView,
      quizContext,
      selectedSnippet,
      showArchMap,
      workspace.course.id
    ]
  );

  const handleAskTutorSnippet = useCallback((snippet: string, quickPrompt?: string) => {
    setSelectedSnippet(snippet);
    setPendingTutorPrompt(quickPrompt ?? 'Explain the highlighted snippet.');
    setIsTutorOpen(true);
  }, []);

  const handleQuizStateChange = useCallback(
    (state: {
      open: boolean;
      status: ChatQuizStatus | null;
      difficulty: QuizDifficulty;
      activeQuestionHeading: string | null;
    }) => {
      setQuizContext(state);
    },
    []
  );

  const handleClearSnippet = useCallback(() => setSelectedSnippet(null), []);
  const handlePendingPromptConsumed = useCallback(() => setPendingTutorPrompt(null), []);

  function handleSelectCitation(citation: ChatSourceCitation) {
    handleSelectChapterByPosition(citation.chapterPosition);
    if (citation.anchorSlug) {
      const targetAnchor = citation.anchorSlug;
      window.setTimeout(() => {
        const element = document.getElementById(targetAnchor);
        element?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    }
  }
  const previousChapter = activeChapterIndex > 0 ? (chapters[activeChapterIndex - 1] ?? null) : null;
  const nextChapter =
    activeChapterIndex >= 0 && activeChapterIndex < chapters.length - 1
      ? (chapters[activeChapterIndex + 1] ?? null)
      : null;
  const completedCount = chapters.filter((item) => item.isCompleted).length;
  const bookmarkedCount = chapters.filter((item) => item.isBookmarked).length;
  const visibleSidebarChapters =
    showBookmarkedOnly && bookmarkedCount > 0
      ? chapters.filter((item) => item.isBookmarked)
      : chapters;
  const estimatedReadMinutes = activeChapter?.contentMd
    ? Math.max(1, Math.round(activeChapter.contentMd.trim().split(/\s+/).length / 220))
    : null;
  const progressPercent =
    chapters.length === 0 ? 0 : Math.round((completedCount / chapters.length) * 100);
  const passedLabCount = labs.filter((item) => item.submission?.status === 'PASSED').length;
  const chaptersComplete = chapters.length > 0 && completedCount >= chapters.length;
  const labsComplete = passedLabCount >= labs.length;
  const canClaimCertificate =
    isAuthenticated &&
    workspace.hasActiveEnrollment &&
    chaptersComplete &&
    labsComplete;

  function selectChapter(chapter: LearnChapterItem) {
    setActiveView('chapters');
    setActiveChapterId(chapter.id);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setIsSidebarOpen(false);
    }
    const nextUrl = `/learn/${workspace.course.slug}/${chapter.slug}`;
    if (typeof window !== 'undefined' && window.location.pathname !== nextUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  }

  function handleSelectChapterByPosition(position: number) {
    const target = chapters.find((item) => item.position === position);
    if (!target) {
      return;
    }
    selectChapter(target);
    setHighlightedChapterId(target.id);
    readerTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => {
      setHighlightedChapterId((current) => (current === target.id ? null : current));
    }, 1800);
  }

  async function handleToggleComplete(chapter: LearnChapterItem) {
    if (!isAuthenticated) {
      return;
    }
    setIsUpdatingProgress(true);
    setErrorMessage(null);
    const nextState = !chapter.isCompleted;

    setChapters((prev) =>
      prev.map((item) =>
        item.id === chapter.id ? { ...item, isCompleted: nextState } : item
      )
    );

    try {
      await apiClientFetch(
        `/api/learn/${workspace.course.slug}/chapters/${chapter.id}/progress`,
        {
          method: 'PUT',
          body: JSON.stringify({ isCompleted: nextState })
        }
      );
      if (nextState) {
        trackAnalyticsEvent({
          eventName: 'chapter_complete',
          courseId: workspace.course.id,
          courseSlug: workspace.course.slug,
          metadata: { chapterId: chapter.id }
        });
      }
    } catch (error) {
      setChapters((prev) =>
        prev.map((item) =>
          item.id === chapter.id ? { ...item, isCompleted: chapter.isCompleted } : item
        )
      );
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to save progress.'
      );
    } finally {
      setIsUpdatingProgress(false);
    }
  }

  async function handleOpenPdf(chapterId: string) {
    setErrorMessage(null);
    try {
      const response = await apiClientFetch<{ downloadUrl: string }>(
        `/api/learn/${workspace.course.slug}/chapters/${chapterId}/pdf-url`
      );
      window.open(response.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to open PDF.'
      );
    }
  }

  function handleQuizScoreSaved(chapterId: string, score: number) {
    setChapters((prev) =>
      prev.map((item) =>
        item.id === chapterId
          ? {
              ...item,
              quizScore: score,
              isCompleted: score >= 60 ? true : item.isCompleted
            }
          : item
      )
    );
  }

  async function handleToggleBookmark(chapter: LearnChapterItem) {
    if (!isAuthenticated) {
      return;
    }
    const nextBookmarked = !Boolean(chapter.isBookmarked);
    setIsTogglingBookmark(true);
    setErrorMessage(null);

    setChapters((prev) =>
      prev.map((item) =>
        item.id === chapter.id ? { ...item, isBookmarked: nextBookmarked } : item
      )
    );

    try {
      await apiClientFetch(
        `/api/learn/${encodeURIComponent(workspace.course.slug)}/chapters/${chapter.id}/note`,
        {
          method: 'PUT',
          body: JSON.stringify({ isBookmarked: nextBookmarked })
        }
      );
    } catch (error) {
      setChapters((prev) =>
        prev.map((item) =>
          item.id === chapter.id
            ? { ...item, isBookmarked: Boolean(chapter.isBookmarked) }
            : item
        )
      );
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to update bookmark.'
      );
    } finally {
      setIsTogglingBookmark(false);
    }
  }

  function handleNoteSaved(chapterId: string, noteMd: string) {
    setChapters((prev) =>
      prev.map((item) => (item.id === chapterId ? { ...item, noteMd } : item))
    );
  }

  function handleLabSubmissionSaved(labId: string, submission: LabSubmissionRecord) {
    setLabs((prev) =>
      prev.map((item) => (item.id === labId ? { ...item, submission } : item))
    );
  }

  async function handleClaimCertificate() {
    setClaimingCert(true);
    setErrorMessage(null);

    try {
      const response = await apiClientFetch<{ certificate: CertificateSummary }>(
        '/api/certificates/claim',
        {
          method: 'POST',
          body: JSON.stringify({
            courseSlug: workspace.course.slug,
            isPublic: claimIsPublic
          })
        }
      );
      setCertificate(response.certificate);
      trackAnalyticsEvent({
        eventName: 'cert_claim',
        courseId: workspace.course.id,
        courseSlug: workspace.course.slug,
        metadata: { certificateCode: response.certificate.certificateCode }
      });
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError
          ? error.message
          : 'Unable to claim certificate right now.'
      );
    } finally {
      setClaimingCert(false);
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-white px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Toggle chapter sidebar"
            onClick={() => setIsSidebarOpen((prev) => !prev)}
          >
            <PanelLeft className="h-4 w-4" />
          </Button>
          <div>
            <Link
              href={`/courses/${workspace.course.slug}`}
              className="text-sm font-semibold text-zinc-900 hover:text-indigo-600 dark:text-zinc-100 dark:hover:text-indigo-400"
            >
              {workspace.course.title}
            </Link>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-zinc-500">
                {completedCount}/{chapters.length} chapters ({progressPercent}%)
              </span>
              {labs.length > 0 && (
                <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
                  · {passedLabCount}/{labs.length} labs
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {labs.length > 0 && (
            <div
              role="group"
              aria-label="Workspace view"
              className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <button
                type="button"
                onClick={() => setActiveView('chapters')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  activeView === 'chapters'
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Chapters
              </button>
              <button
                type="button"
                onClick={() => setActiveView('labs')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  activeView === 'labs'
                    ? 'bg-white text-indigo-700 shadow-xs dark:bg-zinc-800 dark:text-indigo-300'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400'
                }`}
              >
                <Wrench className="h-3.5 w-3.5" />
                Projects &amp; Labs ({passedLabCount}/{labs.length})
              </button>
            </div>
          )}

          <Button
            type="button"
            variant={isTutorOpen ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setIsTutorOpen((prev) => !prev)}
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI Tutor
          </Button>
        </div>
      </div>

      <div className="relative flex flex-1">
        {isSidebarOpen && (
          <>
            <div
              onClick={() => setIsSidebarOpen(false)}
              className="fixed inset-0 top-14 z-20 bg-black/40 lg:hidden"
            />
            <aside className="fixed inset-y-14 left-0 z-30 w-72 shrink-0 overflow-y-auto border-r border-zinc-200 bg-white p-4 shadow-xl lg:static lg:z-auto lg:shadow-none dark:border-zinc-800 dark:bg-zinc-950">
              <div className="mb-3 flex items-center justify-between lg:hidden">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Course Outline
                </span>
                <button
                  type="button"
                  aria-label="Close sidebar"
                  onClick={() => setIsSidebarOpen(false)}
                  className="cursor-pointer rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            <div className="mb-4">
              <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-500">
                <span>Course Progress</span>
                <span className="font-mono">{progressPercent}%</span>
              </div>
              <Progress value={progressPercent} />
            </div>

            {certificate ? (
              <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <Award className="h-4 w-4" />
                  Certificate Earned
                </p>
                <p className="mt-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  {certificate.certificateCode}
                </p>
                <Button size="sm" variant="outline" className="mt-2.5 w-full" asChild>
                  <Link href={`/certificates/${certificate.certificateCode}`}>
                    View &amp; Download PDF
                  </Link>
                </Button>
              </div>
            ) : canClaimCertificate ? (
              <div className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                  <Award className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  Ready for Certificate
                </p>
                <p className="mt-1 text-[11px] text-indigo-800/80 dark:text-indigo-300">
                  All chapters{labs.length > 0 ? ` and ${labs.length} verified lab(s)` : ''} completed! Issue your verifiable Tool School credential.
                </p>
                <label className="mt-2.5 flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-indigo-900/90 dark:text-indigo-200">
                  <input
                    type="checkbox"
                    checked={claimIsPublic}
                    onChange={(event) => setClaimIsPublic(event.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 rounded border-indigo-300 accent-indigo-600"
                  />
                  <span>
                    Make publicly verifiable by code (anyone with the code can verify &amp; download the PDF; toggle privacy anytime).
                  </span>
                </label>
                <Button
                  type="button"
                  size="sm"
                  disabled={claimingCert}
                  onClick={() => void handleClaimCertificate()}
                  className="mt-2.5 w-full"
                >
                  {claimingCert ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Issuing...
                    </>
                  ) : (
                    'Claim Certificate'
                  )}
                </Button>
              </div>
            ) : isAuthenticated &&
              workspace.hasActiveEnrollment &&
              chaptersComplete &&
              !labsComplete ? (
              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                  <Wrench className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  Lab Verification Required
                </p>
                <p className="mt-1 text-[11px] text-amber-800/90 dark:text-amber-300">
                  Chapters done! Pass creator review on {labs.length - passedLabCount} more lab(s) ({passedLabCount}/{labs.length} verified) to unlock your certificate.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setActiveView('labs')}
                  className="mt-2.5 w-full"
                >
                  Open Hands-On Labs
                </Button>
              </div>
            ) : null}

            {bookmarkedCount > 0 && (
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Chapters
                </span>
                <button
                  type="button"
                  onClick={() => setShowBookmarkedOnly((prev) => !prev)}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                    showBookmarkedOnly
                      ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <Bookmark className="h-3 w-3" />
                  Saved ({bookmarkedCount})
                </button>
              </div>
            )}

            <nav aria-label="Course chapters" className="flex flex-col gap-1">
              {visibleSidebarChapters.map((chapter) => {
                const isActive =
                  activeView === 'chapters' && chapter.id === activeChapterId;
                return (
                  <button
                    key={chapter.id}
                    type="button"
                    onClick={() => selectChapter(chapter)}
                    className={`flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-indigo-50 font-medium text-indigo-900 dark:bg-indigo-500/15 dark:text-indigo-200'
                        : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <span className="mt-0.5 shrink-0">
                      {!chapter.canRead ? (
                        <Lock className="h-4 w-4 text-zinc-400" />
                      ) : chapter.isCompleted ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Circle className="h-4 w-4 text-zinc-300 dark:text-zinc-700" />
                      )}
                    </span>
                    <span className="flex-1 leading-snug">
                      <span className="mr-1.5 font-mono text-[11px] text-zinc-400">
                        {String(chapter.position).padStart(2, '0')}
                      </span>
                      {chapter.title}
                      {chapter.quizScore !== null && (
                        <span className="mt-1 block font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                          Quiz: {chapter.quizScore}%
                        </span>
                      )}
                    </span>
                    {chapter.isBookmarked && (
                      <BookmarkCheck
                        aria-label="Bookmarked"
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            {labs.length > 0 && (
              <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <p className="mb-2 px-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Hands-On Labs
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveView('labs');
                    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                      setIsSidebarOpen(false);
                    }
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                    activeView === 'labs'
                      ? 'bg-indigo-50 text-indigo-900 dark:bg-indigo-500/15 dark:text-indigo-200'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Wrench className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    Project Deliverables
                  </span>
                  <span className="font-mono text-[11px]">
                    {passedLabCount}/{labs.length}
                  </span>
                </button>
              </div>
            )}
            </aside>
          </>
        )}

        <div
          ref={readerTopRef}
          className="min-w-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-10"
        >
          {errorMessage && (
            <div className="mx-auto mb-6 max-w-[70ch] rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {errorMessage}
            </div>
          )}

          {activeView === 'labs' ? (
            <CourseLabsPanel
              courseSlug={workspace.course.slug}
              labs={labs}
              hasActiveEnrollment={workspace.hasActiveEnrollment}
              onSubmissionSaved={handleLabSubmissionSaved}
              onActiveLabChange={setActiveLabId}
            />
          ) : !activeChapter ? (
            <div className="mx-auto max-w-[70ch] text-center text-sm text-zinc-500">
              This course has no chapters yet.
            </div>
          ) : !activeChapter.canRead ? (
            <div className="mx-auto max-w-lg rounded-xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
              <Lock className="mx-auto h-7 w-7 text-zinc-400" />
              <h2 className="mt-3 text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                Enroll to unlock &quot;{activeChapter.title}&quot;
              </h2>
              <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
                Unlock lifetime access to read all chapters, complete hands-on project labs, earn your certificate, and study with the AI Tutor.
              </p>
              <Button className="mt-5" asChild>
                <Link href={`/billing/checkout/${workspace.course.slug}`}>
                  Unlock Course — {formatIdr(workspace.course.priceIdr)}
                </Link>
              </Button>
            </div>
          ) : (
            <div
              className={`mx-auto max-w-[70ch] rounded-xl transition-all duration-500 ${
                highlightedChapterId === activeChapter.id
                  ? 'ring-2 ring-indigo-500/60 ring-offset-8 dark:ring-offset-zinc-950'
                  : ''
              }`}
            >
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="neutral">
                    Chapter {String(activeChapter.position).padStart(2, '0')}
                  </Badge>
                  {estimatedReadMinutes !== null && (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      <Clock className="h-3 w-3" />
                      ~{estimatedReadMinutes} min read
                    </span>
                  )}
                  {activeChapter.isFreePreview && !workspace.hasActiveEnrollment && (
                    <Badge variant="accent">Free Preview</Badge>
                  )}
                  {activeChapter.quizScore !== null && (
                    <Badge variant="success">Quiz {activeChapter.quizScore}%</Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant={showArchMap ? 'secondary' : 'outline'}
                    size="sm"
                    onClick={() => setShowArchMap((prev) => !prev)}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    Arch Map
                  </Button>
                  <Button
                    type="button"
                    variant={showSandbox ? 'secondary' : 'outline'}
                    size="sm"
                    onClick={() => setShowSandbox((prev) => !prev)}
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    JS Sandbox
                  </Button>
                  {isAuthenticated && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-pressed={Boolean(activeChapter.isBookmarked)}
                      disabled={isTogglingBookmark}
                      onClick={() => void handleToggleBookmark(activeChapter)}
                    >
                      {activeChapter.isBookmarked ? (
                        <>
                          <BookmarkCheck className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                          Saved
                        </>
                      ) : (
                        <>
                          <Bookmark className="h-3.5 w-3.5" />
                          Bookmark
                        </>
                      )}
                    </Button>
                  )}
                  {activeChapter.hasPdf && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleOpenPdf(activeChapter.id)}
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      Download PDF
                    </Button>
                  )}
                  {isAuthenticated && workspace.hasActiveEnrollment && (
                    <ChapterSummaryDialog
                      courseId={workspace.course.id}
                      courseTitle={workspace.course.title}
                      chapterId={activeChapter.id}
                      chapterSlug={activeChapter.slug}
                      chapterTitle={activeChapter.title}
                      planTier={workspace.viewerPlan?.planTier ?? 'FREE'}
                    />
                  )}
                  {isAuthenticated && workspace.hasActiveEnrollment && (
                    <AutoQuizDialog
                      courseId={workspace.course.id}
                      courseSlug={workspace.course.slug}
                      chapterId={activeChapter.id}
                      chapterTitle={activeChapter.title}
                      planTier={workspace.viewerPlan?.planTier ?? 'FREE'}
                      onScoreSaved={handleQuizScoreSaved}
                      onQuizStateChange={handleQuizStateChange}
                    />
                  )}
                  {isAuthenticated && (
                    <Button
                      type="button"
                      size="sm"
                      variant={activeChapter.isCompleted ? 'secondary' : 'primary'}
                      disabled={isUpdatingProgress}
                      onClick={() => void handleToggleComplete(activeChapter)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {activeChapter.isCompleted ? 'Completed' : 'Mark Complete'}
                    </Button>
                  )}
                </div>
              </div>

              {showArchMap && (
                <InteractiveArchitecturePanel
                  onAskAboutNode={(nodeId, prompt) => {
                    setActiveArchNodeId(nodeId);
                    setIsTutorOpen(true);
                    setPendingTutorPrompt(prompt);
                  }}
                  onClose={() => setShowArchMap(false)}
                />
              )}

              {showSandbox && (
                <InteractiveCodeSandbox onClose={() => setShowSandbox(false)} />
              )}

              <MarkdownRenderer
                content={activeChapter.contentMd ?? ''}
                onAskTutorSnippet={
                  isAuthenticated && workspace.hasActiveEnrollment
                    ? handleAskTutorSnippet
                    : undefined
                }
              />

              <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-6 dark:border-zinc-800">
                {previousChapter ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      selectChapter(previousChapter);
                      readerTopRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Prev: {previousChapter.title}
                  </Button>
                ) : (
                  <span />
                )}

                {nextChapter ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      selectChapter(nextChapter);
                      readerTopRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    Next: {nextChapter.title}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                ) : labs.length > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setActiveView('labs');
                      readerTopRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    Continue to Hands-On Labs
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                ) : null}
              </div>

              <div className="cv-auto-section">
                {isAuthenticated && (
                  <ChapterNotesPanel
                    courseSlug={workspace.course.slug}
                    courseTitle={workspace.course.title}
                    chapterId={activeChapter.id}
                    chapterSlug={activeChapter.slug}
                    chapterTitle={activeChapter.title}
                    chapterPosition={activeChapter.position}
                    initialNoteMd={activeChapter.noteMd ?? ''}
                    onNoteSaved={handleNoteSaved}
                  />
                )}

                <ChapterDiscussionSection
                  courseSlug={workspace.course.slug}
                  chapterId={activeChapter.id}
                  isAuthenticated={isAuthenticated}
                />
              </div>
            </div>
          )}
        </div>

        {isTutorOpen && (
          <AiTutorDrawer
            courseId={workspace.course.id}
            courseSlug={workspace.course.slug}
            courseTitle={workspace.course.title}
            activeChapterId={activeChapter?.id ?? null}
            planTier={workspace.viewerPlan?.planTier ?? 'FREE'}
            isAuthenticated={isAuthenticated}
            hasActiveEnrollment={workspace.hasActiveEnrollment}
            pageContext={pageContext}
            selectedSnippet={selectedSnippet}
            onClearSnippet={handleClearSnippet}
            pendingPrompt={pendingTutorPrompt}
            onPendingPromptConsumed={handlePendingPromptConsumed}
            onSelectChapterByPosition={handleSelectChapterByPosition}
            onSelectCitation={handleSelectCitation}
            onClose={() => setIsTutorOpen(false)}
          />
        )}
      </div>
    </div>
  );
}
