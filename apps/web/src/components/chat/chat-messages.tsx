'use client';

import type { Message } from '@ai-sdk/react';
import type {
  AiStudyMode,
  ChatFeedbackRating,
  ChatSourceCitation
} from '@tool-school/shared';
import {
  BookMarked,
  Box,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
  Wrench
} from 'lucide-react';
import {
  Children,
  Fragment,
  isValidElement,
  useMemo,
  useState,
  type ReactNode
} from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import type { Tutor3dFocusDetail } from '@/lib/tutor-3d-bridge';
import { CitationList } from './citation-list';
import { CodeBlock } from './code-block';

const TOOL_LABELS: Record<string, string> = {
  getStudentProgress: 'Checking course progress',
  getChapterOutline: 'Reading chapter outline',
  searchCurriculum: 'Searching Tool School docs',
  explainQuizConcept: 'Reviewing quiz concept',
  generatePracticeChallenge: 'Drafting practice challenge',
  highlight3DNode: 'Focusing architecture node'
};

const FEEDBACK_TAGS = [
  'Inaccurate',
  'Too vague',
  'Spoiled quiz',
  'Outdated code'
] as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function extractTextFromChildren(children: ReactNode): string {
  if (typeof children === 'string') {
    return children;
  }
  if (Array.isArray(children)) {
    return children.map(extractTextFromChildren).join('');
  }
  if (isValidElement<{ children?: ReactNode }>(children)) {
    return extractTextFromChildren(children.props.children);
  }
  return '';
}

function ToolInvocationPill({
  toolName,
  state
}: {
  toolName: string;
  state: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const label = TOOL_LABELS[toolName] ?? `Running ${toolName}`;
  const isDone = state === 'result';

  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[10px] font-medium text-zinc-600 transition-colors hover:border-indigo-200 hover:text-indigo-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-indigo-500/40"
      >
        {isDone ? (
          <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <Loader2 className="h-3 w-3 animate-spin text-indigo-600 dark:text-indigo-400" />
        )}
        <span>{label}</span>
      </button>
      {expanded && (
        <div className="mt-1 flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1 font-mono text-[10px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
          <Wrench className="h-3 w-3 shrink-0" />
          <span>
            {toolName} · {isDone ? 'completed' : 'running'}
          </span>
        </div>
      )}
    </div>
  );
}

export function ChatMessages({
  messages,
  studyMode,
  isStreaming,
  latestSources,
  lastFocused3dNode,
  latestAssistantMessageId,
  feedbackByMessageId,
  isSubmittingFeedback,
  onSelectChapterByPosition,
  onSelectCitation,
  onRegenerate,
  onSubmitFeedback
}: {
  messages: Message[];
  studyMode: AiStudyMode;
  isStreaming: boolean;
  latestSources: ChatSourceCitation[];
  lastFocused3dNode: Tutor3dFocusDetail | null;
  latestAssistantMessageId: string | null;
  feedbackByMessageId: Record<
    string,
    { rating: ChatFeedbackRating; reason: string | null }
  >;
  isSubmittingFeedback: boolean;
  onSelectChapterByPosition: (position: number) => void;
  onSelectCitation: (citation: ChatSourceCitation) => void;
  onRegenerate: () => void;
  onSubmitFeedback: (
    messageId: string,
    rating: ChatFeedbackRating,
    reason?: string
  ) => Promise<unknown>;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openDownvoteId, setOpenDownvoteId] = useState<string | null>(null);
  const [selectedReason, setSelectedReason] = useState<string>('');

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
      code: ({ children, className }) => {
        const match = /language-([a-z0-9_+-]+)/i.exec(className ?? '');
        const text = extractTextFromChildren(children);
        if (match?.[1] || text.includes('\n')) {
          return (
            <CodeBlock
              code={text.replace(/\n$/, '')}
              language={match?.[1]}
            />
          );
        }
        return (
          <code className="rounded border border-zinc-200 bg-white px-1 py-0.5 font-mono text-[11px] text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100">
            {children}
          </code>
        );
      },
      pre: ({ children }) => <>{children}</>
    }),
    [onSelectChapterByPosition]
  );

  async function handleCopyMessage(message: Message) {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedId(message.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === message.id ? null : current));
      }, 1800);
    } catch {
      void 0;
    }
  }

  let lastAssistantIndex = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.role === 'assistant') {
      lastAssistantIndex = i;
      break;
    }
  }

  return (
    <div className="space-y-4">
      {messages.map((message, index) => {
        const isAssistant = message.role === 'assistant';
        const isLastAssistant = isAssistant && index === lastAssistantIndex;
        const parts = message.parts;
        const hasParts = Array.isArray(parts) && parts.length > 0;
        const persistedId = UUID_PATTERN.test(message.id)
          ? message.id
          : isLastAssistant && latestAssistantMessageId
            ? latestAssistantMessageId
            : null;
        const feedback = persistedId ? feedbackByMessageId[persistedId] : undefined;
        const isDownvoteOpen = persistedId !== null && openDownvoteId === persistedId;

        return (
          <div
            key={message.id}
            className={`flex flex-col gap-1 ${
              isAssistant ? 'items-start' : 'items-end'
            }`}
          >
            <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
              {isAssistant ? `AI Tutor · ${studyMode}` : 'You'}
            </span>
            <div
              className={`max-w-[94%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                isAssistant
                  ? 'border border-zinc-200 bg-zinc-50 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200'
                  : 'whitespace-pre-wrap bg-indigo-600 text-white'
              }`}
            >
              {isAssistant ? (
                <>
                  {hasParts ? (
                    parts.map((part, partIdx) => {
                      if (part.type === 'tool-invocation') {
                        return (
                          <ToolInvocationPill
                            key={`${message.id}-tool-${partIdx}`}
                            toolName={part.toolInvocation.toolName}
                            state={part.toolInvocation.state}
                          />
                        );
                      }
                      if (part.type === 'text') {
                        return (
                          <ReactMarkdown
                            key={`${message.id}-text-${partIdx}`}
                            remarkPlugins={[remarkGfm]}
                            rehypePlugins={[rehypeSanitize]}
                            components={markdownComponents}
                          >
                            {part.text}
                          </ReactMarkdown>
                        );
                      }
                      return null;
                    })
                  ) : (
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      rehypePlugins={[rehypeSanitize]}
                      components={markdownComponents}
                    >
                      {message.content}
                    </ReactMarkdown>
                  )}

                  {isLastAssistant && latestSources.length > 0 && (
                    <CitationList
                      sources={latestSources}
                      onSelectCitation={onSelectCitation}
                    />
                  )}

                  {isLastAssistant && lastFocused3dNode && (
                    <div className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 font-mono text-[10px] text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                      <Box className="h-3 w-3 shrink-0" />
                      <span>
                        Focused node: {lastFocused3dNode.nodeId}
                        {lastFocused3dNode.reason ? ` — ${lastFocused3dNode.reason}` : ''}
                      </span>
                    </div>
                  )}
                </>
              ) : (
                message.content
              )}
            </div>

            {isAssistant && !isStreaming && message.content.trim().length > 0 && (
              <div className="space-y-1.5 px-0.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyMessage(message)}
                    aria-label="Copy response"
                    className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
                  >
                    {copiedId === message.id ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-500" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy
                      </>
                    )}
                  </button>
                  {isLastAssistant && (
                    <button
                      type="button"
                      onClick={onRegenerate}
                      aria-label="Regenerate response"
                      className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-900 dark:hover:text-zinc-200"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Regenerate
                    </button>
                  )}
                  {persistedId && (
                    <>
                      <button
                        type="button"
                        disabled={isSubmittingFeedback}
                        aria-label="Helpful response"
                        aria-pressed={feedback?.rating === 'up'}
                        onClick={() => {
                          setOpenDownvoteId(null);
                          void onSubmitFeedback(persistedId, 'up');
                        }}
                        className={`cursor-pointer rounded p-1 transition-colors disabled:opacity-50 ${
                          feedback?.rating === 'up'
                            ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                            : 'text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-900 dark:hover:text-zinc-200'
                        }`}
                      >
                        <ThumbsUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={isSubmittingFeedback}
                        aria-label="Unhelpful response"
                        aria-pressed={feedback?.rating === 'down'}
                        onClick={() => {
                          setSelectedReason(feedback?.reason ?? '');
                          setOpenDownvoteId((current) =>
                            current === persistedId ? null : persistedId
                          );
                        }}
                        className={`cursor-pointer rounded p-1 transition-colors disabled:opacity-50 ${
                          feedback?.rating === 'down'
                            ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
                            : 'text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-900 dark:hover:text-zinc-200'
                        }`}
                      >
                        <ThumbsDown className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>

                {isDownvoteOpen && persistedId && (
                  <div className="rounded-lg border border-zinc-200 bg-white p-2 shadow-xs dark:border-zinc-800 dark:bg-zinc-950">
                    <p className="mb-1.5 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                      What went wrong?
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {FEEDBACK_TAGS.map((tag) => {
                        const active = selectedReason === tag;
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => setSelectedReason(active ? '' : tag)}
                            className={`cursor-pointer rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                              active
                                ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300'
                                : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                            }`}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isSubmittingFeedback}
                        onClick={() => {
                          void onSubmitFeedback(
                            persistedId,
                            'down',
                            selectedReason || undefined
                          ).then(() => setOpenDownvoteId(null));
                        }}
                        className="cursor-pointer rounded bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
                      >
                        Submit
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenDownvoteId(null)}
                        className="cursor-pointer rounded px-2 py-0.5 text-[10px] text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
