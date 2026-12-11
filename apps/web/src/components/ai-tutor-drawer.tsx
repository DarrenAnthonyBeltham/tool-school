'use client';

import { useChat } from '@ai-sdk/react';
import {
  canUseStudyMode,
  getPlanDefinition,
  type AiStudyMode,
  type PlanTier
} from '@tool-school/shared';
import { Badge, Button, Input } from '@tool-school/ui';
import { ArrowUp, BookMarked, Lock, Sparkles, Square, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import {
  Children,
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { getPublicApiUrl } from '@/lib/api-client';

const STUDY_MODE_OPTIONS: Array<{
  mode: AiStudyMode;
  label: string;
  requiredLabel: string | null;
}> = [
  { mode: 'STANDARD', label: 'Standard', requiredLabel: null },
  { mode: 'ARCHITECT', label: 'Architect', requiredLabel: 'PRO' },
  { mode: 'INTERVIEW', label: 'Interview', requiredLabel: 'MAX' }
];

function splitTextWithCitations(
  text: string,
  onSelectChapterByPosition: (position: number) => void
): ReactNode {
  const regex = /\[Chapter\s+(\d+):\s+([^\]]+)\]/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match = regex.exec(text);

  while (match !== null) {
    const fullMatch = match[0];
    const positionStr = match[1];
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (fullMatch && positionStr) {
      const chapterPosition = Number(positionStr);
      nodes.push(
        <button
          key={`${match.index}-${chapterPosition}`}
          type="button"
          onClick={() => onSelectChapterByPosition(chapterPosition)}
          className="mx-0.5 inline-flex max-w-full cursor-pointer items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-left align-baseline font-mono text-[11px] font-medium leading-snug text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
        >
          <BookMarked className="mt-0.5 h-3 w-3 shrink-0 self-start" />
          <span className="break-words">{fullMatch}</span>
        </button>
      );
    }
    lastIndex = match.index + fullMatch.length;
    match = regex.exec(text);
  }

  if (nodes.length === 0) {
    return text;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.map((node, index) => <Fragment key={index}>{node}</Fragment>);
}

function decorateChildrenWithCitations(
  children: ReactNode,
  onSelectChapterByPosition: (position: number) => void
): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === 'string') {
      return splitTextWithCitations(child, onSelectChapterByPosition);
    }
    return child;
  });
}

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
  onSelectChapterByPosition,
  onClose
}: {
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  activeChapterId: string | null;
  planTier?: PlanTier;
  isAuthenticated: boolean;
  hasActiveEnrollment: boolean;
  onSelectChapterByPosition: (position: number) => void;
  onClose?: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [studyMode, setStudyMode] = useState<AiStudyMode>('STANDARD');
  const [lockedModeHint, setLockedModeHint] = useState<string | null>(null);
  const [hydratedStorage, setHydratedStorage] = useState(false);

  const plan = getPlanDefinition(planTier);
  const storageKey = `tool_school_tutor_chat_${courseId}`;

  const {
    messages,
    setMessages,
    input,
    handleInputChange,
    handleSubmit,
    append,
    status,
    stop,
    error
  } = useChat({
    api: `${getPublicApiUrl()}/api/ai/tutor`,
    credentials: 'include',
    body: {
      courseId,
      chapterId: activeChapterId,
      studyMode
    }
  });

  const isStreaming = status === 'submitted' || status === 'streaming';

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Array<{
          id: string;
          role: 'user' | 'assistant';
          content: string;
        }>;
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed.slice(-40));
        }
      }
    } catch {
      void 0;
    } finally {
      setHydratedStorage(true);
    }
  }, [storageKey, setMessages]);

  useEffect(() => {
    if (!hydratedStorage || isStreaming) {
      return;
    }
    try {
      const compact = messages
        .filter((item) => item.role === 'user' || item.role === 'assistant')
        .slice(-40)
        .map((item) => ({
          id: item.id,
          role: item.role,
          content: item.content
        }));
      if (compact.length === 0) {
        window.localStorage.removeItem(storageKey);
      } else {
        window.localStorage.setItem(storageKey, JSON.stringify(compact));
      }
    } catch {
      void 0;
    }
  }, [hydratedStorage, isStreaming, messages, storageKey]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isStreaming]);

  const markdownComponents = useMemo<Components>(
    () => ({
      p: ({ children }) => (
        <p className="mb-2 last:mb-0">
          {decorateChildrenWithCitations(children, onSelectChapterByPosition)}
        </p>
      ),
      ul: ({ children }) => (
        <ul className="mb-2 list-disc space-y-1 pl-4 last:mb-0">{children}</ul>
      ),
      ol: ({ children }) => (
        <ol className="mb-2 list-decimal space-y-1 pl-4 last:mb-0">{children}</ol>
      ),
      li: ({ children }) => (
        <li>
          {decorateChildrenWithCitations(children, onSelectChapterByPosition)}
        </li>
      ),
      strong: ({ children }) => (
        <strong className="font-semibold text-zinc-900 dark:text-zinc-50">
          {decorateChildrenWithCitations(children, onSelectChapterByPosition)}
        </strong>
      ),
      em: ({ children }) => (
        <em className="italic">
          {decorateChildrenWithCitations(children, onSelectChapterByPosition)}
        </em>
      ),
      blockquote: ({ children }) => (
        <blockquote className="my-2 border-l-2 border-indigo-400 pl-2.5 text-zinc-600 dark:text-zinc-300">
          {decorateChildrenWithCitations(children, onSelectChapterByPosition)}
        </blockquote>
      ),
      code: ({ children }) => (
        <code className="rounded border border-zinc-200 bg-white px-1 py-0.5 font-mono text-[11px] text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100">
          {children}
        </code>
      ),
      pre: ({ children }) => (
        <pre className="my-2 overflow-x-auto rounded-lg bg-zinc-900 p-2.5 font-mono text-[11px] text-zinc-100 [&>code]:border-0 [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-inherit">
          {children}
        </pre>
      )
    }),
    [onSelectChapterByPosition]
  );

  const quickPrompts =
    studyMode === 'ARCHITECT'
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
    <aside className="fixed inset-y-14 right-0 z-30 flex w-full max-w-sm shrink-0 flex-col border-l border-zinc-200 bg-white shadow-xl lg:static lg:z-auto lg:w-96 lg:max-w-none lg:shadow-none dark:border-zinc-800 dark:bg-zinc-950">
      <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Course AI Tutor
          </span>
          <div className="flex items-center gap-1.5">
            <Badge variant="accent">{plan.entitlements.ragTopK}x RAG</Badge>
            {messages.length > 0 && !isStreaming && (
              <button
                type="button"
                aria-label="Clear tutor chat"
                title="Clear chat"
                onClick={() => {
                  setMessages([]);
                  try {
                    window.localStorage.removeItem(storageKey);
                  } catch {
                    void 0;
                  }
                }}
                className="cursor-pointer rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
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
          <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-4">
            {messages.length === 0 ? (
              <div className="space-y-3 pt-2">
                <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Ask anything about the chapters in this course. Click any inline{' '}
                  <span className="font-mono text-indigo-600 dark:text-indigo-400">
                    [Chapter X: ...]
                  </span>{' '}
                  citation to jump directly to the source section.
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
              messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex flex-col gap-1 ${
                    message.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                    {message.role === 'user' ? 'You' : `AI Tutor · ${studyMode}`}
                  </span>
                  <div
                    className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      message.role === 'user'
                        ? 'whitespace-pre-wrap bg-indigo-600 text-white'
                        : 'border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200'
                    }`}
                  >
                    {message.role === 'assistant' ? (
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        rehypePlugins={[rehypeSanitize]}
                        components={markdownComponents}
                      >
                        {message.content}
                      </ReactMarkdown>
                    ) : (
                      message.content
                    )}
                  </div>
                </div>
              ))
            )}

            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                <p>{parseErrorMessage(error)}</p>
                <Link
                  href="/pricing"
                  className="mt-1.5 inline-block font-medium underline"
                >
                  Compare AI plans &amp; upgrade in /pricing
                </Link>
              </div>
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800"
          >
            <Input
              value={input}
              onChange={handleInputChange}
              placeholder={
                studyMode === 'ARCHITECT'
                  ? 'Ask about trade-offs or failure modes...'
                  : studyMode === 'INTERVIEW'
                    ? 'Ask for an interview drill or review...'
                    : 'Ask about this course...'
              }
              disabled={isStreaming}
              className="text-xs"
            />
            {isStreaming ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Stop generation"
                onClick={() => stop()}
              >
                <Square className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button
                type="submit"
                size="icon"
                aria-label="Send message"
                disabled={input.trim().length === 0}
              >
                <ArrowUp className="h-4 w-4" />
              </Button>
            )}
          </form>
        </>
      )}
    </aside>
  );
}
