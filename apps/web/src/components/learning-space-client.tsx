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
  Keyboard,
  Layers,
  List,
  Loader2,
  Lock,
  MessageSquareText,
  PanelLeft,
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
import { extractMarkdownHeadings, MarkdownRenderer } from './markdown-renderer';
import { useToast } from './toast-provider';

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
  const { toast } = useToast();
  const [readScrollPercent, setReadScrollPercent] = useState(0);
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
    }
    if (window.innerWidth >= 1280) {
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
  const chapterHeadings = useMemo(
    () => (activeChapter?.contentMd ? extractMarkdownHeadings(activeChapter.contentMd) : []),
    [activeChapter?.contentMd]
  );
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
        toast({
          title: 'Chapter marked complete',
          description: chapter.title,
          variant: 'success'
        });
      } else {
        toast({ title: 'Chapter unmarked', durationMs: 2000 });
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
      toast({
        title: nextBookmarked ? 'Saved to bookmarks' : 'Removed from bookmarks',
        variant: nextBookmarked ? 'success' : 'default',
        durationMs: 2000
      });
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
      toast({
        title: 'Verified certificate issued!',
        description: `Credential code: ${response.certificate.certificateCode}`,
        variant: 'success',
        durationMs: 4500
      });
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

  useEffect(() => {
    setReadScrollPercent(0);
    const scrollContainer = readerTopRef.current;
    if (!scrollContainer) {
      return;
    }
    const updateProgress = () => {
      const containerMax = scrollContainer.scrollHeight - scrollContainer.clientHeight;
      if (containerMax > 20) {
        const pct = Math.min(100, Math.max(0, Math.round((scrollContainer.scrollTop / containerMax) * 100)));
        setReadScrollPercent(pct);
        return;
      }
      const docEl = document.documentElement;
      const winMax = docEl.scrollHeight - window.innerHeight;
      if (winMax > 20) {
        setReadScrollPercent(Math.min(100, Math.max(0, Math.round((window.scrollY / winMax) * 100))));
      }
    };
    updateProgress();
    scrollContainer.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('scroll', updateProgress, { passive: true });
    return () => {
      scrollContainer.removeEventListener('scroll', updateProgress);
      window.removeEventListener('scroll', updateProgress);
    };
  }, [activeChapterId, activeView]);

  const keydownHandlerRef = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keydownHandlerRef.current = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    if (document.querySelector('[role="dialog"], dialog[open]')) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === '[' && previousChapter) {
      event.preventDefault();
      selectChapter(previousChapter);
      readerTopRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (key === ']' && nextChapter) {
      event.preventDefault();
      selectChapter(nextChapter);
      readerTopRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (key === 't') {
      event.preventDefault();
      setIsTutorOpen((prev) => !prev);
    } else if (key === 's') {
      event.preventDefault();
      setIsSidebarOpen((prev) => !prev);
    } else if (key === 'b' && isAuthenticated && activeChapter?.canRead) {
      event.preventDefault();
      void handleToggleBookmark(activeChapter);
    }
  };

  useEffect(() => {
    const listener = (event: KeyboardEvent) => keydownHandlerRef.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col">
      <div className="sticky top-14 z-20 flex items-center justify-between gap-2 border-b border-black/10 bg-[#f8f6f1]/95 px-3 py-2 backdrop-blur-md sm:px-4 sm:py-2.5 dark:border-white/10 dark:bg-[#151618]/95">
        {activeView === 'chapters' && activeChapter?.canRead && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-black/5 dark:bg-white/8"
          >
            <div
              className="h-full w-full origin-left bg-[#1d4ed8] transition-transform duration-150 ease-out dark:bg-[#60a5fa]"
              style={{ transform: `scaleX(${readScrollPercent / 100})` }}
            />
          </div>
        )}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Toggle chapter sidebar"
            className="shrink-0"
            onClick={() => setIsSidebarOpen((prev) => !prev)}
          >
            <PanelLeft className="h-4 w-4" strokeWidth={1.5} />
          </Button>
          <div className="min-w-0">
            <Link
              href={`/courses/${workspace.course.slug}`}
              className="block truncate text-sm font-medium text-[#1a1917] transition-colors hover:text-[#1d4ed8] dark:text-[#eceae4] dark:hover:text-[#93c5fd]"
            >
              {workspace.course.title}
            </Link>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="font-mono text-xs text-[#6f6a63] tabular-nums dark:text-[#848078]">
                {completedCount}/{chapters.length} chapters ({progressPercent}%)
              </span>
              {labs.length > 0 && (
                <span className="font-mono text-xs text-[#1d4ed8] tabular-nums dark:text-[#93c5fd]">
                  · {passedLabCount}/{labs.length} labs
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {labs.length > 0 && (
            <div
              role="group"
              aria-label="Workspace view"
              className="inline-flex rounded-lg border border-black/10 bg-[#f2efe9] p-0.5 dark:border-white/10 dark:bg-[#101113]"
            >
              <button
                type="button"
                onClick={() => setActiveView('chapters')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-colors sm:px-2.5 ${
                  activeView === 'chapters'
                    ? 'bg-[#fdfcf9] text-[#1a1917] shadow-[0_1px_2px_rgba(26,25,23,0.06)] dark:bg-[#24262b] dark:text-[#eceae4]'
                    : 'text-[#6f6a63] hover:text-[#1a1917] dark:text-[#848078] dark:hover:text-[#eceae4]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Chapters</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('labs')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium tabular-nums transition-colors sm:px-2.5 ${
                  activeView === 'labs'
                    ? 'bg-[#fdfcf9] text-[#1d4ed8] shadow-[0_1px_2px_rgba(26,25,23,0.06)] dark:bg-[#24262b] dark:text-[#93c5fd]'
                    : 'text-[#6f6a63] hover:text-[#1a1917] dark:text-[#848078] dark:hover:text-[#eceae4]'
                }`}
              >
                <Wrench className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="sm:hidden">Labs</span>
                <span className="hidden sm:inline">
                  Labs ({passedLabCount}/{labs.length})
                </span>
              </button>
            </div>
          )}

          <Button
            type="button"
            variant={isTutorOpen ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setIsTutorOpen((prev) => !prev)}
          >
            <MessageSquareText className="h-4 w-4" strokeWidth={1.5} />
            <span className="hidden sm:inline">Tutor</span>
          </Button>
        </div>
      </div>

      <div className="relative flex flex-1">
        {isSidebarOpen && (
          <>
            <div
              onClick={() => setIsSidebarOpen(false)}
              className="fixed inset-0 top-14 z-20 bg-[#101113]/45 lg:hidden"
            />
            <aside className="fixed top-14 bottom-0 left-0 z-30 w-72 shrink-0 overflow-y-auto border-r border-black/10 bg-[#f2efe9] p-4 shadow-[0_8px_24px_rgba(26,25,23,0.12)] lg:static lg:z-auto lg:shadow-none dark:border-white/10 dark:bg-[#101113]">
              <div className="mb-3 flex items-center justify-between lg:hidden">
                <span className="text-xs font-medium text-[#6f6a63] dark:text-[#848078]">
                  Course outline
                </span>
                <button
                  type="button"
                  aria-label="Close sidebar"
                  onClick={() => setIsSidebarOpen(false)}
                  className="cursor-pointer rounded-md p-1 text-[#6f6a63] hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#848078] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
            <div className="mb-4">
              <div className="mb-1.5 flex items-center justify-between text-xs text-[#6f6a63] dark:text-[#848078]">
                <span>Course progress</span>
                <span className="font-mono tabular-nums">{progressPercent}%</span>
              </div>
              <Progress value={progressPercent} />
            </div>

            {certificate ? (
              <div className="mb-4 rounded-xl border border-[#15803d]/25 bg-[#eef7f0] p-3 dark:border-[#4ade80]/25 dark:bg-[#4ade80]/10">
                <p className="flex items-center gap-1.5 text-xs font-medium text-[#15803d] dark:text-[#86efac]">
                  <Award className="h-4 w-4" strokeWidth={1.5} />
                  Certificate earned
                </p>
                <p className="mt-1 font-mono text-xs text-[#15803d] tabular-nums dark:text-[#4ade80]">
                  {certificate.certificateCode}
                </p>
                <Button size="sm" variant="outline" className="mt-2.5 w-full" asChild>
                  <Link href={`/certificates/${certificate.certificateCode}`}>
                    View and download PDF
                  </Link>
                </Button>
              </div>
            ) : canClaimCertificate ? (
              <div className="mb-4 rounded-xl border border-[#1d4ed8]/25 bg-[#fdfcf9] p-3 dark:border-[#60a5fa]/30 dark:bg-[#1b1d20]">
                <p className="flex items-center gap-1.5 text-xs font-medium text-[#1a1917] dark:text-[#eceae4]">
                  <Award className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]" strokeWidth={1.5} />
                  Ready for certificate
                </p>
                <p className="mt-1 text-xs text-[#57534e] dark:text-[#a4a096]">
                  All chapters{labs.length > 0 ? ` and ${labs.length} verified lab(s)` : ''} completed. Issue your verifiable Tool School credential.
                </p>
                <label className="mt-2.5 flex cursor-pointer items-start gap-2 text-xs leading-snug text-[#57534e] dark:text-[#a4a096]">
                  <input
                    type="checkbox"
                    checked={claimIsPublic}
                    onChange={(event) => setClaimIsPublic(event.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 rounded border-black/20 accent-[#1d4ed8]"
                  />
                  <span>
                    Make publicly verifiable by code (toggle privacy anytime).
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
                      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                      Issuing
                    </>
                  ) : (
                    'Claim certificate'
                  )}
                </Button>
              </div>
            ) : isAuthenticated &&
              workspace.hasActiveEnrollment &&
              chaptersComplete &&
              !labsComplete ? (
              <div className="mb-4 rounded-xl border border-[#b45309]/25 bg-[#fef8eb] p-3 dark:border-[#f59e0b]/25 dark:bg-[#f59e0b]/10">
                <p className="flex items-center gap-1.5 text-xs font-medium text-[#92400e] dark:text-[#fcd34d]">
                  <Wrench className="h-4 w-4" strokeWidth={1.5} />
                  Lab verification required
                </p>
                <p className="mt-1 text-xs text-[#92400e]/90 dark:text-[#fcd34d]/90">
                  Chapters completed. Pass review on {labs.length - passedLabCount} remaining lab(s) ({passedLabCount}/{labs.length} verified) to issue your certificate.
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

              {chapterHeadings.length >= 2 && (
                <nav
                  aria-label="Chapter sections"
                  className="mb-6 rounded-xl border border-black/10 bg-[#f2efe9]/70 px-3.5 py-3 dark:border-white/10 dark:bg-[#1b1d20]"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6f6a63] dark:text-[#848078]">
                      <List className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]" strokeWidth={1.5} />
                      On this page
                    </span>
                    <span className="hidden items-center gap-1.5 font-mono text-xs text-[#6f6a63] sm:inline-flex dark:text-[#848078]">
                      <Keyboard className="h-4 w-4" strokeWidth={1.5} />
                      [ ] Prev/Next · T Tutor · S Sidebar · B Bookmark
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {chapterHeadings.map((heading, idx) => (
                      <button
                        key={`${heading.id}-${idx}`}
                        type="button"
                        onClick={() => {
                          const el = document.getElementById(heading.id);
                          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors ${
                          heading.level === 2
                            ? 'border-black/10 bg-[#fdfcf9] font-medium text-[#1a1917] hover:border-black/22 hover:text-[#1d4ed8] dark:border-white/10 dark:bg-[#151618] dark:text-[#eceae4] dark:hover:border-white/22 dark:hover:text-[#93c5fd]'
                            : 'border-transparent bg-[#efeae0]/80 text-[#57534e] hover:text-[#1a1917] dark:bg-[#24262b] dark:text-[#a4a096] dark:hover:text-[#eceae4]'
                        }`}
                      >
                        {heading.text}
                      </button>
                    ))}
                  </div>
                </nav>
              )}

              <MarkdownRenderer
                content={activeChapter.contentMd ?? ''}
                onAskTutorSnippet={
                  isAuthenticated && workspace.hasActiveEnrollment
                    ? handleAskTutorSnippet
                    : undefined
                }
              />

              <div className="mt-10 flex flex-col gap-3 border-t border-black/10 pt-6 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
                {previousChapter ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-w-0 max-w-full justify-start sm:max-w-[48%]"
                    onClick={() => {
                      selectChapter(previousChapter);
                      readerTopRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    <span className="truncate">Prev: {previousChapter.title}</span>
                  </Button>
                ) : (
                  <span className="hidden sm:inline" />
                )}

                {nextChapter ? (
                  <Button
                    type="button"
                    size="sm"
                    className="min-w-0 max-w-full justify-between sm:max-w-[48%]"
                    onClick={() => {
                      selectChapter(nextChapter);
                      readerTopRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <span className="truncate">Next: {nextChapter.title}</span>
                    <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                  </Button>
                ) : labs.length > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    className="min-w-0 max-w-full"
                    onClick={() => {
                      setActiveView('labs');
                      readerTopRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <Wrench className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                    <span className="truncate">Continue to labs</span>
                    <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} />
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
          <>
            <div
              onClick={() => setIsTutorOpen(false)}
              className="fixed inset-0 top-14 z-20 bg-[#101113]/45 lg:hidden"
            />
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
          </>
        )}
      </div>
    </div>
  );
}
