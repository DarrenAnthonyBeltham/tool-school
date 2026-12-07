'use client';

import { useChat } from '@ai-sdk/react';
import { Badge, Button, Input } from '@tool-school/ui';
import { ArrowUp, BookMarked, Lock, Sparkles, Square } from 'lucide-react';
import Link from 'next/link';
import {
  Children,
  Fragment,
  useEffect,
  useMemo,
  useRef,
  type ReactNode
} from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { getPublicApiUrl } from '@/lib/api-client';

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
  isAuthenticated,
  hasActiveEnrollment,
  onSelectChapterByPosition
}: {
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  activeChapterId: string | null;
  isAuthenticated: boolean;
  hasActiveEnrollment: boolean;
  onSelectChapterByPosition: (position: number) => void;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const {
    messages,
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
      chapterId: activeChapterId
    }
  });

  const isStreaming = status === 'submitted' || status === 'streaming';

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

  const quickPrompts = [
    'Summarize the core architectural takeaway from this course.',
    'Check my progress and recommend which chapter to study next.',
    'Show the full chapter outline of this course.'
  ];

  return (
    <aside className="flex w-96 shrink-0 flex-col border-l border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Course AI Tutor
          </span>
          <Badge variant="accent">Course-Scoped RAG</Badge>
        </div>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Grounded exclusively in indexed chapters of {courseTitle}.
        </p>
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
                    {message.role === 'user' ? 'You' : 'AI Tutor'}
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
                  href="/billing"
                  className="mt-1.5 inline-block font-medium underline"
                >
                  Manage AI plan & quota in /billing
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
              placeholder="Ask about this course..."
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