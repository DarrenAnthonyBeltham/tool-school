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
import {
  ArrowDown,
  History,
  Loader2,
  Lock,
  MessageSquareText,
  Plus,
  RotateCcw,
  X
} from 'lucide-react';
import Link from 'next/link';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent
} from 'react';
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
const PINNED_BOTTOM_THRESHOLD_PX = 72;

interface ParsedTutorError {
  code: string | null;
  message: string;
  retryAfterSec: number | null;
}

function parseStructuredError(error: Error): ParsedTutorError {
  try {
    const parsed = JSON.parse(error.message) as {
      error?: {
        code?: unknown;
        message?: unknown;
        details?: { retryAfterSec?: unknown };
      };
    };
    const code = typeof parsed.error?.code === 'string' ? parsed.error.code : null;
    const message =
      typeof parsed.error?.message === 'string' &&
      parsed.error.message.trim().length > 0
        ? parsed.error.message
        : error.message;
    const rawRetry = parsed.error?.details?.retryAfterSec;
    const retryAfterSec =
      typeof rawRetry === 'number' && Number.isFinite(rawRetry) && rawRetry > 0
        ? Math.ceil(rawRetry)
        : null;

    return { code, message, retryAfterSec };
  } catch {
    return {
      code: null,
      message: error.message || 'Unable to reach the course tutor.',
      retryAfterSec: null
    };
  }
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
  const isPinnedToBottomRef = useRef(true);
  const selectedSnippetRef = useRef(selectedSnippet);
  selectedSnippetRef.current = selectedSnippet;
  const onClearSnippetRef = useRef(onClearSnippet);
  onClearSnippetRef.current = onClearSnippet;

  const [studyMode, setStudyMode] = useState<AiStudyMode>('STANDARD');
  const [lockedModeHint, setLockedModeHint] = useState<string | null>(null);
  const [showThreads, setShowThreads] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState(DEFAULT_DRAWER_WIDTH);
  const [isPinnedToBottom, setIsPinnedToBottom] = useState(true);
  const [retryCountdown, setRetryCountdown] = useState(0);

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
    persistedIdByClientId,
    feedbackByMessageId,
    sourcesByMessageId,
    groundingByMessageId,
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

  const parsedError = useMemo(
    () => (error ? parseStructuredError(error) : null),
    [error]
  );

  useEffect(() => {
    if (!parsedError || parsedError.code !== 'RATE_LIMITED') {
      setRetryCountdown(0);
      return;
    }

    const initialSeconds = parsedError.retryAfterSec ?? 30;
    setRetryCountdown(initialSeconds);

    const timer = window.setInterval(() => {
      setRetryCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [parsedError]);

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
    isPinnedToBottomRef.current = true;
    setIsPinnedToBottom(true);
    void append({ role: 'user', content: promptToSend });
    if (selectedSnippetRef.current) {
      queueMicrotask(() => {
        onClearSnippetRef.current();
      });
    }
  }, [
    append,
    hasActiveEnrollment,
    isAuthenticated,
    isStreaming,
    onPendingPromptConsumed,
    pendingPrompt
  ]);

  useEffect(() => {
    if (isPinnedToBottomRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isStreaming]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) {
      return;
    }
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const pinned = distanceFromBottom < PINNED_BOTTOM_THRESHOLD_PX;
    if (pinned !== isPinnedToBottomRef.current) {
      isPinnedToBottomRef.current = pinned;
      setIsPinnedToBottom(pinned);
    }
  }

  function scrollToBottom() {
    isPinnedToBottomRef.current = true;
    setIsPinnedToBottom(true);
    const el = scrollRef.current;
    if (el) {
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollTo({
        top: el.scrollHeight,
        behavior: prefersReducedMotion ? 'auto' : 'smooth'
      });
    }
  }

  function handleResizeKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    event.preventDefault();
    const step = event.shiftKey ? 48 : 16;
    const delta = event.key === 'ArrowLeft' ? step : -step;
    const maxAllowed = Math.min(
      MAX_DRAWER_WIDTH,
      Math.max(MIN_DRAWER_WIDTH, window.innerWidth - 768)
    );
    setDrawerWidth((previous) =>
      Math.min(maxAllowed, Math.max(MIN_DRAWER_WIDTH, previous + delta))
    );
  }

  function handleChatFormSubmit(event: FormEvent<HTMLFormElement>) {
    isPinnedToBottomRef.current = true;
    setIsPinnedToBottom(true);
    handleSubmit(event);
    if (selectedSnippet) {
      queueMicrotask(() => {
        onClearSnippet();
      });
    }
  }

  function handleQuickPromptClick(prompt: string) {
    isPinnedToBottomRef.current = true;
    setIsPinnedToBottom(true);
    void append({ role: 'user', content: prompt });
    if (selectedSnippet) {
      queueMicrotask(() => {
        onClearSnippet();
      });
    }
  }

  function startResize(event: ReactMouseEvent<HTMLDivElement>) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = drawerWidth;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = startX - moveEvent.clientX;
      const maxAllowed = Math.min(
        MAX_DRAWER_WIDTH,
        Math.max(MIN_DRAWER_WIDTH, window.innerWidth - 768)
      );
      const nextWidth = Math.min(
        maxAllowed,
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

  const showUpgradeLink =
    parsedError?.code === 'QUOTA_EXCEEDED' || parsedError?.code === 'FORBIDDEN';
  const isRateLimited = parsedError?.code === 'RATE_LIMITED';

  return (
    <aside
      data-tutor-width=""
      style={{ '--tutor-width': `${drawerWidth}px` } as React.CSSProperties}
      className="fixed top-14 bottom-0 right-0 z-30 flex w-full max-w-sm shrink-0 flex-col border-l border-black/10 bg-[#fdfcf9] lg:relative lg:inset-auto lg:z-auto lg:max-w-none dark:border-white/10 dark:bg-[#1b1d20]"
    >
      <style>{`@media (min-width: 1024px) { aside[data-tutor-width] { width: var(--tutor-width); } }`}</style>
      <div className="flex h-full w-full flex-col">
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize course tutor drawer"
          aria-valuenow={Math.round(drawerWidth)}
          aria-valuemin={MIN_DRAWER_WIDTH}
          aria-valuemax={MAX_DRAWER_WIDTH}
          tabIndex={0}
          onMouseDown={startResize}
          onKeyDown={handleResizeKeyDown}
          className="hidden lg:block lg:absolute lg:inset-y-0 lg:-left-1 lg:z-10 lg:w-2 lg:cursor-col-resize hover:bg-[#1d4ed8]/20 focus-visible:bg-[#1d4ed8]/30 focus-visible:outline-none dark:hover:bg-[#60a5fa]/20 dark:focus-visible:bg-[#60a5fa]/30"
        />

        <div className="border-b border-black/10 px-4 py-3 dark:border-white/10">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-medium text-[#1a1917] dark:text-[#eceae4]">
              <MessageSquareText
                className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]"
                strokeWidth={1.5}
              />
              Course tutor
            </span>
            <div className="flex items-center gap-1">
              <Badge variant="accent">{plan.entitlements.ragTopK}x RAG</Badge>
              {remainingMonthlyQuota !== null && (
                <Badge variant="neutral">
                  <span className="tabular-nums">{remainingMonthlyQuota}</span> left
                </Badge>
              )}
              {isAuthenticated && hasActiveEnrollment && (
                <>
                  <button
                    type="button"
                    aria-label="Toggle thread history"
                    title="Saved threads"
                    onClick={() => setShowThreads((prev) => !prev)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-xs transition-colors ${
                      showThreads
                        ? 'bg-[#efeae0] text-[#1a1917] dark:bg-[#24262b] dark:text-[#eceae4]'
                        : 'text-[#6f6a63] hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#848078] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]'
                    }`}
                  >
                    <History className="h-4 w-4" strokeWidth={1.5} />
                    {threads.length > 0 && (
                      <span className="font-mono text-xs tabular-nums">
                        {threads.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Start new conversation"
                    title="New chat"
                    disabled={isStreaming}
                    onClick={() => {
                      isPinnedToBottomRef.current = true;
                      setIsPinnedToBottom(true);
                      startNewThread();
                      setShowThreads(false);
                    }}
                    className="cursor-pointer rounded-md p-1 text-[#6f6a63] transition-colors hover:bg-[#efeae0] hover:text-[#1a1917] disabled:opacity-50 dark:text-[#848078] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]"
                  >
                    <Plus className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                </>
              )}
              {onClose && (
                <button
                  type="button"
                  aria-label="Close course tutor"
                  onClick={onClose}
                  className="cursor-pointer rounded-md p-1 text-[#6f6a63] transition-colors hover:bg-[#efeae0] hover:text-[#1a1917] lg:hidden dark:text-[#848078] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              )}
            </div>
          </div>
          <p className="mt-1 text-xs text-[#6f6a63] dark:text-[#848078]">
            Grounded exclusively in indexed chapters of {courseTitle}.
          </p>

          {isAuthenticated && hasActiveEnrollment && (
            <div className="mt-3 space-y-2">
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-black/10 bg-[#f2efe9] p-1 dark:border-white/10 dark:bg-[#101113]">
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
                      className={`flex cursor-pointer items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                        isSelected
                          ? 'border-black/10 bg-[#fdfcf9] text-[#1d4ed8] dark:border-white/10 dark:bg-[#24262b] dark:text-[#60a5fa]'
                          : unlocked
                            ? 'border-transparent text-[#57534e] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:text-[#eceae4]'
                            : 'border-transparent text-[#6f6a63] hover:text-[#1a1917] dark:text-[#848078] dark:hover:text-[#eceae4]'
                      }`}
                    >
                      {!unlocked && (
                        <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                      )}
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>

              {lockedModeHint && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#1d4ed8]/20 bg-[#1d4ed8]/5 px-2.5 py-2 text-xs text-[#1a1917] dark:border-[#60a5fa]/25 dark:bg-[#60a5fa]/10 dark:text-[#eceae4]">
                  <span>{lockedModeHint}</span>
                  <Link
                    href="/pricing"
                    className="shrink-0 font-medium text-[#1d4ed8] underline underline-offset-2 dark:text-[#60a5fa]"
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
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 bg-[#f2efe9] text-[#57534e] dark:border-white/10 dark:bg-[#101113] dark:text-[#a4a096]">
              <Lock className="h-4 w-4" strokeWidth={1.5} />
            </div>
            <p className="mt-3 text-sm font-medium text-[#1a1917] dark:text-[#eceae4]">
              Enrollment required
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#57534e] dark:text-[#a4a096]">
              {isAuthenticated
                ? 'Purchase this playbook to ask the course-scoped tutor questions and receive cited explanations.'
                : 'Sign in and enroll in this course to unlock the course tutor.'}
            </p>
            <Button size="sm" className="mt-4" asChild>
              <Link
                href={
                  isAuthenticated
                    ? `/billing/checkout/${courseSlug}`
                    : `/login?next=/learn/${courseSlug}`
                }
              >
                {isAuthenticated ? 'Unlock course' : 'Sign in'}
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
                  isPinnedToBottomRef.current = true;
                  setIsPinnedToBottom(true);
                  void selectThread(threadId);
                  setShowThreads(false);
                }}
                onNewThread={() => {
                  isPinnedToBottomRef.current = true;
                  setIsPinnedToBottom(true);
                  startNewThread();
                  setShowThreads(false);
                }}
                onRenameThread={renameThread}
                onDeleteThread={deleteThread}
              />
            )}

            <div className="relative flex min-h-0 flex-1 flex-col">
              <div
                ref={scrollRef}
                onScroll={handleScroll}
                className="flex-1 space-y-4 overflow-y-auto p-4"
              >
                {isLoadingMessages ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center justify-center gap-2 py-12 text-xs text-[#6f6a63] dark:text-[#848078]"
                  >
                    <Loader2
                      className="motion-reduce:animate-none h-4 w-4 animate-spin text-[#1d4ed8] dark:text-[#60a5fa]"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    Loading conversation...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="space-y-3 pt-2">
                    <p className="text-xs leading-relaxed text-[#57534e] dark:text-[#a4a096]">
                      Ask anything about the chapters in this course. Click any inline{' '}
                      <span className="font-mono text-[#1d4ed8] dark:text-[#60a5fa]">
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
                          onClick={() => handleQuickPromptClick(prompt)}
                          className="cursor-pointer rounded-lg border border-black/10 bg-[#f8f6f1] px-3 py-2 text-left text-xs text-[#1a1917] transition-colors hover:border-[#1d4ed8]/40 hover:bg-[#efeae0] disabled:opacity-50 dark:border-white/10 dark:bg-[#151618] dark:text-[#eceae4] dark:hover:border-[#60a5fa]/40 dark:hover:bg-[#24262b]"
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
                    status={status}
                    isStreaming={isStreaming}
                    latestSources={latestSources}
                    sourcesByMessageId={sourcesByMessageId}
                    groundingByMessageId={groundingByMessageId}
                    persistedIdByClientId={persistedIdByClientId}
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

                {(parsedError || threadError) && (
                  <div
                    role="alert"
                    aria-live="assertive"
                    className="rounded-lg border border-rose-300/60 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
                  >
                    <p className="leading-relaxed">
                      {parsedError ? parsedError.message : threadError}
                    </p>
                    {parsedError && showUpgradeLink && (
                      <Link
                        href="/pricing"
                        className="mt-2 inline-block font-medium text-[#1d4ed8] underline underline-offset-2 dark:text-[#60a5fa]"
                      >
                        Compare AI plans &amp; upgrade
                      </Link>
                    )}
                    {parsedError && !showUpgradeLink && (
                      <div className="mt-2">
                        <button
                          type="button"
                          disabled={
                            isStreaming || (isRateLimited && retryCountdown > 0)
                          }
                          onClick={() => void reload()}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-black/15 bg-[#fdfcf9] px-2.5 py-1 text-xs font-medium tabular-nums text-[#1a1917] transition-colors hover:bg-[#efeae0] disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-[#1b1d20] dark:text-[#eceae4] dark:hover:bg-[#24262b]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                          {isRateLimited && retryCountdown > 0
                            ? `Retry in ${retryCountdown}s`
                            : 'Retry'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {!isPinnedToBottom && messages.length > 0 && (
                <div
                  role="status"
                  aria-live="polite"
                  className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-4"
                >
                  <button
                    type="button"
                    onClick={scrollToBottom}
                    className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/15 bg-[#fdfcf9] px-3 py-1.5 text-xs font-medium text-[#1a1917] transition-colors hover:bg-[#efeae0] dark:border-white/15 dark:bg-[#1b1d20] dark:text-[#eceae4] dark:hover:bg-[#24262b]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Jump to latest
                  </button>
                </div>
              )}
            </div>

            <ChatInput
              value={input}
              onChange={handleInputChange}
              onSubmit={handleChatFormSubmit}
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
