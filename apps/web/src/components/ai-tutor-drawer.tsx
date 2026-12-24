'use client';

import {
  canUseStudyMode,
  getPlanDefinition,
  type AiStudyMode,
  type ChatPageContext,
  type ChatSourceCitation,
  type PlanTier
} from '@tool-school/shared';
import { Badge, Button } from '@tool-school/ui';
import { History, Loader2, Lock, Plus, Sparkles, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { useTutorChat } from '@/hooks/use-tutor-chat';
import { ChatInput } from './chat/chat-input';
import { ChatMessages } from './chat/chat-messages';
import { ChatThreadList } from './chat/chat-thread-list';

const STUDY_MODE_OPTIONS: Array<{
  mode: AiStudyMode;
  label: string;
  requiredLabel: string | null;
}> = [
  { mode: 'STANDARD', label: 'Standard', requiredLabel: null },
  { mode: 'ARCHITECT', label: 'Architect', requiredLabel: 'PRO' },
  { mode: 'INTERVIEW', label: 'Interview', requiredLabel: 'MAX' }
];

const MIN_DRAWER_WIDTH = 340;
const MAX_DRAWER_WIDTH = 620;
const DEFAULT_DRAWER_WIDTH = 384;

function parseErrorMessage(error: Error): string {
  try {
    const parsed = JSON.parse(error.message) as {
      error?: { message?: string };
    };
    if (parsed.error?.message) {
      return parsed.error.message;
    }
  } catch {
    return error.message;
  }
  return error.message;
}

export function AiTutorDrawer({
  courseId,
  courseSlug,
  courseTitle,
  activeChapterId,
  planTier = 'FREE',
  isAuthenticated,
  hasActiveEnrollment,
  pageContext,
  selectedSnippet,
  onClearSnippet,
  pendingPrompt = null,
  onPendingPromptConsumed,
  onSelectChapterByPosition,
  onSelectCitation,
  onClose
}: {
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  activeChapterId: string | null;
  planTier?: PlanTier;
  isAuthenticated: boolean;
  hasActiveEnrollment: boolean;
  pageContext: ChatPageContext;
  selectedSnippet: string | null;
  onClearSnippet: () => void;
  pendingPrompt?: string | null;
  onPendingPromptConsumed?: () => void;
  onSelectChapterByPosition: (position: number) => void;
  onSelectCitation: (citation: ChatSourceCitation) => void;
  onClose?: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [studyMode, setStudyMode] = useState<AiStudyMode>('STANDARD');
  const [lockedModeHint, setLockedModeHint] = useState<string | null>(null);
  const [showThreads, setShowThreads] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState(DEFAULT_DRAWER_WIDTH);

  const plan = getPlanDefinition(planTier);

  const {
    messages,
    input,
    handleInputChange,
    handleSubmit,
    append,
    reload,
    status,
    stop,
    error,
    threads,
    isLoadingThreads,
    activeThreadId,
    latestAssistantMessageId,
    feedbackByMessageId,
    remainingMonthlyQuota,
    latestSources,
    lastFocused3dNode,
    isLoadingMessages,
    threadError,
    isMutatingThread,
    isSubmittingFeedback,
    selectThread,
    startNewThread,
    renameThread,
    deleteThread,
    submitFeedback
  } = useTutorChat({
    courseId,
    activeChapterId,
    studyMode,
    pageContext,
    isAuthenticated,
    hasActiveEnrollment
  });

  const isStreaming = status === 'submitted' || status === 'streaming';

  useEffect(() => {
    if (
      !pendingPrompt ||
      isStreaming ||
      !isAuthenticated ||
      !hasActiveEnrollment
    ) {
      return;
    }
    const promptToSend = pendingPrompt;
    onPendingPromptConsumed?.();
    void append({ role: 'user', content: promptToSend });
  }, [
    append,
    hasActiveEnrollment,
    isAuthenticated,
    isStreaming,
    onPendingPromptConsumed,
    pendingPrompt
  ]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isStreaming]);

  function startResize(event: ReactMouseEvent<HTMLDivElement>) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = drawerWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = startX - moveEvent.clientX;
      const nextWidth = Math.min(
        MAX_DRAWER_WIDTH,
        Math.max(MIN_DRAWER_WIDTH, startWidth + delta)
      );
      setDrawerWidth(nextWidth);
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }

  const quickPrompts =
    pageContext.quizStatus === 'in_progress'
      ? [
          'Explain the core concept behind this quiz heading without revealing the answer.',
          'What common misconception trips engineers up on this topic?',
          'Ask me a guiding question to help me reason through this.'
        ]
      : studyMode === 'ARCHITECT'
        ? [
            'Compare the main architectural trade-offs and failure modes covered in this course.',
            'What production bottlenecks should I watch for when implementing these chapters?',
            'Which chapter invariants protect data integrity under concurrency?'
          ]
        : studyMode === 'INTERVIEW'
          ? [
              'Quiz me like a staff engineer on the hardest design decision in this course.',
              'Give me a concise design-review defense of this course architecture and probe my edge cases.',
              'Check my weak quiz chapters and drill me on the first gap.'
            ]
          : [
              'Summarize the core architectural takeaway from this course.',
              'Check my progress and recommend which chapter to study next.',
              'Show the full chapter outline of this course.'
            ];

  return (
    <aside
      data-tutor-width=""
      style={{ '--tutor-width': `${drawerWidth}px` } as React.CSSProperties}
      className="fixed inset-y-14 right-0 z-30 flex w-full max-w-sm shrink-0 flex-col border-l border-zinc-200 bg-white shadow-xl lg:relative lg:inset-auto lg:z-auto lg:max-w-none lg:shadow-none dark:border-zinc-800 dark:bg-zinc-950"
    >
      <style>{`@media (min-width: 1024px) { aside[data-tutor-width] { width: var(--tutor-width); } }`}</style>
      <div className="flex h-full w-full flex-col">
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize AI Tutor drawer"
          onMouseDown={startResize}
          className="hidden lg:block lg:absolute lg:inset-y-0 lg:-left-1 lg:z-10 lg:w-2 lg:cursor-col-resize hover:bg-indigo-500/20"
        />

        <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
              <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Course AI Tutor
            </span>
            <div className="flex items-center gap-1">
              <Badge variant="accent">{plan.entitlements.ragTopK}x RAG</Badge>
              {remainingMonthlyQuota !== null && (
                <Badge variant="neutral">{remainingMonthlyQuota} left</Badge>
              )}
              {isAuthenticated && hasActiveEnrollment && (
                <>
                  <button
                    type="button"
                    aria-label="Toggle thread history"
                    title="Saved threads"
                    onClick={() => setShowThreads((prev) => !prev)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-[11px] transition-colors ${
                      showThreads
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                        : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    <History className="h-3.5 w-3.5" />
                    {threads.length > 0 && (
                      <span className="font-mono text-[10px]">{threads.length}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Start new conversation"
                    title="New chat"
                    disabled={isStreaming}
                    onClick={() => {
                      startNewThread();
                      setShowThreads(false);
                    }}
                    className="cursor-pointer rounded-md p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-50 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              {onClose && (
                <button
                  type="button"
                  aria-label="Close AI Tutor"
                  onClick={onClose}
                  className="cursor-pointer rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 lg:hidden dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Grounded exclusively in indexed chapters of {courseTitle}.
          </p>

          {isAuthenticated && hasActiveEnrollment && (
            <div className="mt-3 space-y-2">
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-900">
                {STUDY_MODE_OPTIONS.map((option) => {
                  const unlocked = canUseStudyMode(planTier, option.mode);
                  const isSelected = studyMode === option.mode;
                  return (
                    <button
                      key={option.mode}
                      type="button"
                      onClick={() => {
                        if (!unlocked) {
                          setLockedModeHint(
                            `${option.label} mode unlocks on ${option.requiredLabel === 'MAX' ? 'Staff Max' : 'Builder Pro'}.`
                          );
                          return;
                        }
                        setLockedModeHint(null);
                        setStudyMode(option.mode);
                      }}
                      className={`flex cursor-pointer items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                        isSelected
                          ? 'bg-white text-indigo-700 shadow-xs dark:bg-zinc-800 dark:text-indigo-300'
                          : unlocked
                            ? 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                            : 'text-zinc-400 hover:text-zinc-600 dark:text-zinc-500'
                      }`}
                    >
                      {!unlocked && <Lock className="h-2.5 w-2.5 shrink-0" />}
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>

              {lockedModeHint && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-[11px] text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
                  <span>{lockedModeHint}</span>
                  <Link
                    href="/pricing"
                    className="shrink-0 font-semibold text-indigo-700 underline dark:text-indigo-300"
                  >
                    Upgrade
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>

        {!isAuthenticated || !hasActiveEnrollment ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <Lock className="h-6 w-6 text-zinc-400" />
            <p className="mt-3 text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Enrollment Required
            </p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              {isAuthenticated
                ? 'Purchase this playbook to ask the course-scoped AI Tutor questions and receive cited explanations.'
                : 'Sign in and enroll in this course to unlock the AI Tutor.'}
            </p>
            <Button size="sm" className="mt-4" asChild>
              <Link
                href={
                  isAuthenticated
                    ? `/billing/checkout/${courseSlug}`
                    : `/login?next=/learn/${courseSlug}`
                }
              >
                {isAuthenticated ? 'Unlock Course' : 'Sign In'}
              </Link>
            </Button>
          </div>
        ) : (
          <>
            {showThreads && (
              <ChatThreadList
                threads={threads}
                activeThreadId={activeThreadId}
                activeChapterId={activeChapterId}
                isLoading={isLoadingThreads}
                isMutating={isMutatingThread}
                onSelectThread={(threadId) => {
                  void selectThread(threadId);
                  setShowThreads(false);
                }}
                onNewThread={() => {
                  startNewThread();
                  setShowThreads(false);
                }}
                onRenameThread={renameThread}
                onDeleteThread={deleteThread}
              />
            )}

            <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-4">
              {isLoadingMessages ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-500">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                  Loading conversation...
                </div>
              ) : messages.length === 0 ? (
                <div className="space-y-3 pt-2">
                  <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Ask anything about the chapters in this course. Click any inline{' '}
                    <span className="font-mono text-indigo-600 dark:text-indigo-400">
                      [Chapter X: ...]
                    </span>{' '}
                    citation or source chip to jump directly to the source section.
                  </p>
                  <div className="flex flex-col gap-2">
                    {quickPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={isStreaming}
                        onClick={() => void append({ role: 'user', content: prompt })}
                        className="cursor-pointer rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-left text-xs text-zinc-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50/60 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-indigo-500/40"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <ChatMessages
                  messages={messages}
                  studyMode={studyMode}
                  isStreaming={isStreaming}
                  latestSources={latestSources}
                  lastFocused3dNode={lastFocused3dNode}
                  latestAssistantMessageId={latestAssistantMessageId}
                  feedbackByMessageId={feedbackByMessageId}
                  isSubmittingFeedback={isSubmittingFeedback}
                  onSelectChapterByPosition={onSelectChapterByPosition}
                  onSelectCitation={onSelectCitation}
                  onRegenerate={() => void reload()}
                  onSubmitFeedback={submitFeedback}
                />
              )}

              {(error || threadError) && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                  <p>{error ? parseErrorMessage(error) : threadError}</p>
                  {error && (
                    <Link
                      href="/pricing"
                      className="mt-1.5 inline-block font-medium underline"
                    >
                      Compare AI plans &amp; upgrade in /pricing
                    </Link>
                  )}
                </div>
              )}
            </div>

            <ChatInput
              value={input}
              onChange={handleInputChange}
              onSubmit={handleSubmit}
              onStop={() => stop()}
              isStreaming={isStreaming}
              studyMode={studyMode}
              selectedSnippet={selectedSnippet}
              onClearSnippet={onClearSnippet}
              quizStatus={pageContext.quizStatus}
            />
          </>
        )}
      </div>
    </aside>
  );
}
