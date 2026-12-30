'use client';

import type { Message } from '@ai-sdk/react';
import {
  practiceChallengeSchema,
  type AiStudyMode,
  type ChatFeedbackRating,
  type ChatSourceCitation,
  type PracticeChallenge
} from '@tool-school/shared';
import {
  AlertCircle,
  BookMarked,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  Lock,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
  Wrench
} from 'lucide-react';
import Link from 'next/link';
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
import {
  extractGroundingFromParts,
  extractSourcesFromParts,
  type MessageGroundingMeta
} from '@/hooks/use-tutor-chat';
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

const STUDY_MODE_LABELS: Record<AiStudyMode, string> = {
  STANDARD: 'Standard',
  ARCHITECT: 'Architect',
  INTERVIEW: 'Interview'
};

const FEEDBACK_TAGS = [
  'Inaccurate',
  'Too vague',
  'Spoiled quiz',
  'Outdated code'
] as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PracticeChallengeToolResult =
  | {
      locked: true;
      requiredPlan: string;
      upgradeUrl: string;
      message: string;
    }
  | {
      locked: false;
      blocked: true;
      message: string;
    }
  | {
      locked: false;
      blocked: false;
      challenge: PracticeChallenge;
    };

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsePracticeChallengeResult(
  raw: unknown
): PracticeChallengeToolResult | null {
  if (!isRecordObject(raw)) {
    return null;
  }

  if (raw.locked === true) {
    return {
      locked: true,
      requiredPlan: typeof raw.requiredPlan === 'string' ? raw.requiredPlan : 'PRO',
      upgradeUrl:
        typeof raw.upgradeUrl === 'string' && raw.upgradeUrl.startsWith('/')
          ? raw.upgradeUrl
          : '/pricing',
      message:
        typeof raw.message === 'string' && raw.message.trim().length > 0
          ? raw.message
          : 'Practice challenges require Builder Pro or Staff Max.'
    };
  }

  if (raw.locked === false && raw.blocked === true) {
    return {
      locked: false,
      blocked: true,
      message:
        typeof raw.message === 'string' && raw.message.trim().length > 0
          ? raw.message
          : 'Complete your active chapter quiz before generating a practice challenge.'
    };
  }

  if (raw.locked === false && raw.blocked === false && 'challenge' in raw) {
    const parsed = practiceChallengeSchema.safeParse(raw.challenge);
    if (parsed.success) {
      return {
        locked: false,
        blocked: false,
        challenge: parsed.data
      };
    }
  }

  return null;
}

function PracticeChallengeCard({
  result
}: {
  result: PracticeChallengeToolResult;
}) {
  const [showHints, setShowHints] = useState(false);
  const [showRubric, setShowRubric] = useState(false);

  if (result.locked) {
    const planLabel =
      result.requiredPlan === 'MAX' ? 'Staff Max' : 'Builder Pro';
    return (
      <div className="my-2 rounded-lg border border-black/10 bg-[#fdfcf9] p-3 text-xs text-[#1a1917] dark:border-white/10 dark:bg-[#1b1d20] dark:text-[#eceae4]">
        <div className="flex items-start gap-2">
          <Lock
            className="mt-0.5 h-4 w-4 shrink-0 text-[#6f6a63] dark:text-[#848078]"
            strokeWidth={1.5}
          />
          <div className="min-w-0 space-y-1.5">
            <p className="leading-relaxed text-[#57534e] dark:text-[#a4a096]">
              {result.message}
            </p>
            <Link
              href={result.upgradeUrl}
              className="inline-block font-medium text-[#1d4ed8] underline underline-offset-2 dark:text-[#60a5fa]"
            >
              Upgrade to {planLabel}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (result.blocked) {
    return (
      <div className="my-2 flex items-start gap-2 rounded-lg border border-amber-700/20 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-200">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
        <p className="leading-relaxed">{result.message}</p>
      </div>
    );
  }

  const { challenge } = result;

  return (
    <div className="my-2.5 rounded-lg border border-black/10 bg-[#fdfcf9] p-3.5 text-xs text-[#1a1917] dark:border-white/10 dark:bg-[#1b1d20] dark:text-[#eceae4]">
      <div className="flex flex-wrap items-center gap-2 border-b border-black/10 pb-2 dark:border-white/10">
        <span className="inline-flex items-center rounded border border-[#1d4ed8]/25 bg-[#1d4ed8]/8 px-2 py-0.5 font-mono text-xs font-medium text-[#1d4ed8] dark:border-[#60a5fa]/30 dark:bg-[#60a5fa]/10 dark:text-[#60a5fa]">
          {challenge.difficulty}
        </span>
        <span className="min-w-0 truncate text-xs text-[#6f6a63] dark:text-[#848078]">
          {challenge.targetChapterTitle}
        </span>
      </div>

      <h4 className="mt-2.5 text-sm font-semibold leading-snug text-[#1a1917] dark:text-[#eceae4]">
        {challenge.title}
      </h4>

      <p className="mt-1.5 leading-relaxed text-[#57534e] dark:text-[#a4a096]">
        {challenge.scenario}
      </p>

      <div className="mt-2.5 rounded-md border border-black/10 bg-[#f8f6f1] px-3 py-2 dark:border-white/10 dark:bg-[#151618]">
        <p className="text-xs font-medium text-[#6f6a63] dark:text-[#848078]">
          Prompt
        </p>
        <p className="mt-1 leading-relaxed text-[#1a1917] dark:text-[#eceae4]">
          {challenge.prompt}
        </p>
      </div>

      <div className="mt-3 space-y-1.5 border-t border-black/10 pt-2.5 dark:border-white/10">
        <div>
          <button
            type="button"
            aria-expanded={showHints}
            onClick={() => setShowHints((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-xs font-medium text-[#57534e] transition-colors hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]"
          >
            {showHints ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
            )}
            <span className="tabular-nums">
              Starter hints ({challenge.starterHints.length})
            </span>
          </button>
          {showHints && (
            <ul className="mt-1.5 list-disc space-y-1 pl-6 text-xs leading-relaxed text-[#57534e] dark:text-[#a4a096]">
              {challenge.starterHints.map((hint, idx) => (
                <li key={idx}>{hint}</li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <button
            type="button"
            aria-expanded={showRubric}
            onClick={() => setShowRubric((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-xs font-medium text-[#57534e] transition-colors hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]"
          >
            {showRubric ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
            )}
            <span className="tabular-nums">
              Evaluation rubric ({challenge.evaluationRubric.length})
            </span>
          </button>
          {showRubric && (
            <ul className="mt-1.5 list-disc space-y-1 pl-6 text-xs leading-relaxed text-[#57534e] dark:text-[#a4a096]">
              {challenge.evaluationRubric.map((criterion, idx) => (
                <li key={idx}>{criterion}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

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
          className="mx-0.5 inline-flex max-w-full cursor-pointer items-center gap-1 rounded-md border border-[#1d4ed8]/20 bg-[#1d4ed8]/8 px-1.5 py-0.5 text-left align-baseline font-mono text-xs font-medium leading-snug text-[#1d4ed8] transition-colors hover:bg-[#1d4ed8]/15 dark:border-[#60a5fa]/25 dark:bg-[#60a5fa]/10 dark:text-[#60a5fa] dark:hover:bg-[#60a5fa]/20"
        >
          <BookMarked
            className="mt-0.5 h-3.5 w-3.5 shrink-0 self-start"
            strokeWidth={1.5}
          />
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
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-[#fdfcf9] px-2.5 py-1 font-mono text-xs font-medium text-[#57534e] transition-colors hover:border-[#1d4ed8]/30 hover:text-[#1d4ed8] dark:border-white/10 dark:bg-[#1b1d20] dark:text-[#a4a096] dark:hover:border-[#60a5fa]/35 dark:hover:text-[#60a5fa]"
      >
        {isDone ? (
          <CheckCircle2
            className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400"
            strokeWidth={1.5}
          />
        ) : (
          <Loader2
            className="h-3.5 w-3.5 animate-spin text-[#1d4ed8] dark:text-[#60a5fa]"
            strokeWidth={1.5}
          />
        )}
        <span>{label}</span>
      </button>
      {expanded && (
        <div className="mt-1 flex items-center gap-1.5 rounded-md border border-black/10 bg-[#fdfcf9] px-2.5 py-1 font-mono text-xs text-[#6f6a63] dark:border-white/10 dark:bg-[#1b1d20] dark:text-[#848078]">
          <Wrench className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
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
  status,
  isStreaming,
  latestSources,
  sourcesByMessageId,
  groundingByMessageId,
  persistedIdByClientId,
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
  status: 'submitted' | 'streaming' | 'ready' | 'error';
  isStreaming: boolean;
  latestSources: ChatSourceCitation[];
  sourcesByMessageId: Record<string, ChatSourceCitation[]>;
  groundingByMessageId: Record<string, MessageGroundingMeta>;
  persistedIdByClientId: Record<string, string>;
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
        <strong className="font-semibold text-[#1a1917] dark:text-[#eceae4]">
          {decorateChildrenWithCitations(children, onSelectChapterByPosition)}
        </strong>
      ),
      em: ({ children }) => (
        <em className="italic">
          {decorateChildrenWithCitations(children, onSelectChapterByPosition)}
        </em>
      ),
      blockquote: ({ children }) => (
        <blockquote className="my-2 border-l-2 border-[#1d4ed8]/60 pl-2.5 text-[#57534e] dark:border-[#60a5fa]/60 dark:text-[#a4a096]">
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
          <code className="rounded border border-black/10 bg-[#fdfcf9] px-1 py-0.5 font-mono text-xs text-[#1a1917] dark:border-white/10 dark:bg-[#1b1d20] dark:text-[#eceae4]">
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
          : persistedIdByClientId[message.id] ??
            (isLastAssistant && latestAssistantMessageId
              ? latestAssistantMessageId
              : null);
        const feedback = persistedId ? feedbackByMessageId[persistedId] : undefined;
        const isDownvoteOpen = persistedId !== null && openDownvoteId === persistedId;

        const messageSources = isAssistant
          ? extractSourcesFromParts(message.parts) ??
            (persistedId ? sourcesByMessageId[persistedId] : undefined) ??
            sourcesByMessageId[message.id] ??
            (isLastAssistant ? latestSources : undefined) ??
            []
          : [];

        const grounding = isAssistant
          ? extractGroundingFromParts(message.parts) ??
            (persistedId ? groundingByMessageId[persistedId] : undefined) ??
            groundingByMessageId[message.id] ??
            null
          : null;

        return (
          <div
            key={message.id}
            className={`flex flex-col gap-1 ${
              isAssistant ? 'items-start' : 'items-end'
            }`}
          >
            <span className="text-xs font-medium text-[#6f6a63] dark:text-[#848078]">
              {isAssistant
                ? `Course tutor · ${STUDY_MODE_LABELS[studyMode]}`
                : 'You'}
            </span>
            <div
              className={`max-w-[94%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                isAssistant
                  ? 'border border-black/10 bg-[#f8f6f1] text-[#1a1917] dark:border-white/10 dark:bg-[#151618] dark:text-[#eceae4]'
                  : 'whitespace-pre-wrap bg-[#1a1917] text-[#f8f6f1] dark:border dark:border-white/10 dark:bg-[#24262b] dark:text-[#eceae4]'
              }`}
            >
              {isAssistant ? (
                <>
                  {hasParts ? (
                    parts.map((part, partIdx) => {
                      if (part.type === 'tool-invocation') {
                        const invocation = part.toolInvocation;
                        if (
                          invocation.toolName === 'generatePracticeChallenge' &&
                          invocation.state === 'result'
                        ) {
                          const parsedChallenge = parsePracticeChallengeResult(
                            invocation.result
                          );
                          if (parsedChallenge) {
                            return (
                              <PracticeChallengeCard
                                key={`${message.id}-challenge-${partIdx}`}
                                result={parsedChallenge}
                              />
                            );
                          }
                        }
                        return (
                          <ToolInvocationPill
                            key={`${message.id}-tool-${partIdx}`}
                            toolName={invocation.toolName}
                            state={invocation.state}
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

                  {messageSources.length > 0 && (
                    <CitationList
                      sources={messageSources}
                      onSelectCitation={onSelectCitation}
                    />
                  )}

                  {isLastAssistant && lastFocused3dNode && (
                    <div className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-emerald-700/20 bg-emerald-50 px-2 py-1 font-mono text-xs text-emerald-900 dark:border-emerald-400/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                      <Box className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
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
              <div className="w-full max-w-[94%] space-y-1.5 px-0.5">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyMessage(message)}
                    aria-label="Copy response"
                    className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-mono text-xs text-[#6f6a63] transition-colors hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#848078] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]"
                  >
                    {copiedId === message.id ? (
                      <>
                        <Check
                          className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400"
                          strokeWidth={1.5}
                        />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                        Copy
                      </>
                    )}
                  </button>
                  {isLastAssistant && (
                    <button
                      type="button"
                      onClick={onRegenerate}
                      aria-label="Regenerate response"
                      className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-mono text-xs text-[#6f6a63] transition-colors hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#848078] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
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
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                            : 'text-[#6f6a63] hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#848078] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]'
                        }`}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" strokeWidth={1.5} />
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
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400'
                            : 'text-[#6f6a63] hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#848078] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]'
                        }`}
                      >
                        <ThumbsDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </>
                  )}
                  {grounding &&
                    grounding.allGrounded &&
                    grounding.citedChapterPositions.length > 0 && (
                      <span
                        className="ml-auto inline-flex items-center gap-1 font-mono text-xs tabular-nums text-[#6f6a63] dark:text-[#848078]"
                        title={`Grounded in chapters ${grounding.citedChapterPositions.join(', ')}`}
                      >
                        <Check
                          className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400"
                          strokeWidth={1.5}
                        />
                        Grounded in {grounding.citedChapterPositions.length} ch
                      </span>
                    )}
                </div>

                {isDownvoteOpen && persistedId && (
                  <div className="rounded-lg border border-black/10 bg-[#fdfcf9] p-2.5 dark:border-white/10 dark:bg-[#1b1d20]">
                    <p className="mb-1.5 text-xs font-medium text-[#57534e] dark:text-[#a4a096]">
                      What went wrong?
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {FEEDBACK_TAGS.map((tag) => {
                        const active = selectedReason === tag;
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => setSelectedReason(active ? '' : tag)}
                            className={`cursor-pointer rounded-md border px-2 py-0.5 text-xs font-medium transition-colors ${
                              active
                                ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300'
                                : 'border-black/10 bg-[#f8f6f1] text-[#57534e] hover:border-black/20 dark:border-white/10 dark:bg-[#151618] dark:text-[#a4a096] dark:hover:border-white/20'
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
                        className="cursor-pointer rounded bg-[#1a1917] px-2.5 py-1 text-xs font-medium text-[#f8f6f1] transition-colors hover:bg-[#1a1917]/85 disabled:opacity-50 dark:bg-[#eceae4] dark:text-[#151618] dark:hover:bg-[#eceae4]/85"
                      >
                        Submit
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenDownvoteId(null)}
                        className="cursor-pointer rounded px-2 py-1 text-xs text-[#6f6a63] transition-colors hover:text-[#1a1917] dark:text-[#848078] dark:hover:text-[#eceae4]"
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

      {status === 'submitted' && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-xl border border-black/10 bg-[#f8f6f1] px-3.5 py-2.5 text-xs text-[#6f6a63] dark:border-white/10 dark:bg-[#151618] dark:text-[#848078]"
        >
          <Loader2
            className="h-4 w-4 shrink-0 animate-spin text-[#1d4ed8] dark:text-[#60a5fa]"
            strokeWidth={1.5}
          />
          <span>Searching indexed chapters...</span>
        </div>
      )}
    </div>
  );
}
