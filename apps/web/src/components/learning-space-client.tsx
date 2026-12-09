'use client';

import { Badge, Button, Progress } from '@tool-school/ui';
import {
  CheckCircle2,
  Circle,
  FileDown,
  Lock,
  PanelLeft,
  Sparkles
} from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import type { LearnChapterItem, LearnWorkspaceResponse } from '@/lib/api-types';
import { formatIdr } from '@/lib/format';
import { AiTutorDrawer } from './ai-tutor-drawer';
import { AutoQuizDialog } from './auto-quiz-dialog';
import { ChapterSummaryDialog } from './chapter-summary-dialog';
import { MarkdownRenderer } from './markdown-renderer';

export function LearningSpaceClient({
  workspace,
  initialChapterSlug,
  isAuthenticated
}: {
  workspace: LearnWorkspaceResponse;
  initialChapterSlug?: string;
  isAuthenticated: boolean;
}) {
  const readerTopRef = useRef<HTMLDivElement | null>(null);
  const [chapters, setChapters] = useState<LearnChapterItem[]>(workspace.chapters);
  const initialSelected =
    chapters.find((item) => item.slug === initialChapterSlug) ?? chapters[0] ?? null;

  const [activeChapterId, setActiveChapterId] = useState<string | null>(
    initialSelected?.id ?? null
  );
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isTutorOpen, setIsTutorOpen] = useState(true);
  const [highlightedChapterId, setHighlightedChapterId] = useState<string | null>(null);
  const [isUpdatingProgress, setIsUpdatingProgress] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeChapter = chapters.find((item) => item.id === activeChapterId) ?? null;
  const completedCount = chapters.filter((item) => item.isCompleted).length;
  const progressPercent =
    chapters.length === 0 ? 0 : Math.round((completedCount / chapters.length) * 100);

  function selectChapter(chapter: LearnChapterItem) {
    setActiveChapterId(chapter.id);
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

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-950">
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
                {completedCount}/{chapters.length} completed ({progressPercent}%)
              </span>
            </div>
          </div>
        </div>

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

      <div className="flex flex-1">
        {isSidebarOpen && (
          <aside className="w-72 shrink-0 border-r border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="mb-4">
              <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-500">
                <span>Course Progress</span>
                <span className="font-mono">{progressPercent}%</span>
              </div>
              <Progress value={progressPercent} />
            </div>

            <nav className="flex flex-col gap-1">
              {chapters.map((chapter) => {
                const isActive = chapter.id === activeChapterId;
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
                  </button>
                );
              })}
            </nav>
          </aside>
        )}

        <div ref={readerTopRef} className="flex-1 overflow-y-auto px-6 py-10 sm:px-10">
          {errorMessage && (
            <div className="mx-auto mb-6 max-w-[70ch] rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {errorMessage}
            </div>
          )}

          {!activeChapter ? (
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
                Purchase lifetime access to read all paid chapters, download attached PDFs, and
                study with the course-scoped AI Tutor.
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
                <div className="flex items-center gap-2">
                  <Badge variant="neutral">
                    Chapter {String(activeChapter.position).padStart(2, '0')}
                  </Badge>
                  {activeChapter.isFreePreview && !workspace.hasActiveEnrollment && (
                    <Badge variant="accent">Free Preview</Badge>
                  )}
                  {activeChapter.quizScore !== null && (
                    <Badge variant="success">Quiz {activeChapter.quizScore}%</Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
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

              <MarkdownRenderer content={activeChapter.contentMd ?? ''} />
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
            onSelectChapterByPosition={handleSelectChapterByPosition}
          />
        )}
      </div>
    </div>
  );
}