'use client';

import { Check, Copy, MessageSquareText } from 'lucide-react';
import {
  Children,
  isValidElement,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode
} from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { useToast } from './toast-provider';

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export interface MarkdownHeadingItem {
  id: string;
  text: string;
  level: 2 | 3;
}

function createUniqueSlugger() {
  const counts = new Map<string, number>();
  return (rawText: string): string => {
    const base = slugifyHeading(rawText);
    if (!base) {
      return '';
    }
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen + 1}`;
  };
}

export function extractMarkdownHeadings(markdown: string): MarkdownHeadingItem[] {
  const headings: MarkdownHeadingItem[] = [];
  const nextSlug = createUniqueSlugger();
  let inFence = false;
  for (const rawLine of markdown.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      continue;
    }
    const match = /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(trimmed);
    if (!match) {
      continue;
    }
    const level = match[1]?.length === 2 ? 2 : 3;
    const cleanText = (match[2] ?? '').replace(/[`*_[\]]/g, '').trim();
    const id = nextSlug(cleanText);
    if (cleanText && id) {
      headings.push({ id, text: cleanText, level });
    }
  }
  return headings;
}

function getNodeText(children: ReactNode): string {
  return Children.toArray(children)
    .map((child) => {
      if (typeof child === 'string' || typeof child === 'number') {
        return String(child);
      }
      if (typeof child === 'object' && child !== null && 'props' in child) {
        const props = (child as { props?: { children?: ReactNode } }).props;
        return props?.children ? getNodeText(props.children) : '';
      }
      return '';
    })
    .join('');
}

function CodeBlockFrame({
  children,
  onAskTutorSnippet
}: {
  children: ReactNode;
  onAskTutorSnippet?: (snippet: string, quickPrompt?: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  const { codeText, language } = useMemo(() => {
    const childArray = Children.toArray(children);
    const firstChild = childArray[0];
    let detectedLang = 'code';
    if (isValidElement(firstChild)) {
      const el = firstChild as ReactElement<{ className?: string; children?: ReactNode }>;
      const className = el.props?.className ?? '';
      const langMatch = /language-([a-z0-9_+-]+)/i.exec(className);
      if (langMatch?.[1]) {
        detectedLang = langMatch[1].toLowerCase();
      }
    }
    return {
      codeText: getNodeText(children).replace(/\n$/, ''),
      language: detectedLang
    };
  }, [children]);

  const handleCopy = useCallback(async () => {
    if (!codeText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      toast({ title: 'Code copied to clipboard', variant: 'success', durationMs: 1800 });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast({ title: 'Unable to access clipboard', variant: 'error' });
    }
  }, [codeText, toast]);

  return (
    <div className="not-prose group relative my-5 overflow-hidden rounded-xl border border-black/12 bg-[#101113] dark:border-white/12">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#1b1d20] px-3.5 py-2">
        <span className="font-mono text-xs text-[#a4a096]">
          {language}
        </span>
        <div className="flex items-center gap-1.5">
          {onAskTutorSnippet && codeText.length >= 10 && (
            <button
              type="button"
              onClick={() =>
                onAskTutorSnippet(
                  codeText.slice(0, 1500),
                  `Walk through this ${language} snippet line-by-line and point out any edge cases.`
                )
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#60a5fa]/30 bg-[#60a5fa]/10 px-2 py-0.5 font-mono text-xs font-medium text-[#93c5fd] transition-colors hover:bg-[#60a5fa]/20"
            >
              <MessageSquareText className="h-3.5 w-3.5" strokeWidth={1.5} />
              Explain
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label="Copy code snippet"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/12 bg-[#24262b] px-2 py-0.5 font-mono text-xs font-medium text-[#eceae4] transition-colors hover:border-white/25 hover:bg-[#2d3036]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#4ade80]" strokeWidth={1.5} />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                Copy
              </>
            )}
          </button>
        </div>
      </div>
      <pre className="code-scroll m-0 overflow-x-auto bg-transparent p-4 font-mono text-[13px] leading-relaxed text-[#eceae4]">
        {children}
      </pre>
    </div>
  );
}

interface SelectionPopoverState {
  text: string;
  top: number;
  left: number;
}

export const MarkdownRenderer = memo(function MarkdownRenderer({
  content,
  onAskTutorSnippet
}: {
  content: string;
  onAskTutorSnippet?: (snippet: string, quickPrompt?: string) => void;
}) {
  const articleRef = useRef<HTMLElement | null>(null);
  const [popover, setPopover] = useState<SelectionPopoverState | null>(null);

  const nextHeadingSlug = createUniqueSlugger();
  const components: Components = {
    h1: ({ children }) => {
      const id = nextHeadingSlug(getNodeText(children));
      return (
        <h1 id={id || undefined} className="scroll-mt-24">
          {children}
        </h1>
      );
    },
    h2: ({ children }) => {
      const id = nextHeadingSlug(getNodeText(children));
      return (
        <h2 id={id || undefined} className="scroll-mt-24">
          {children}
        </h2>
      );
    },
    h3: ({ children }) => {
      const id = nextHeadingSlug(getNodeText(children));
      return (
        <h3 id={id || undefined} className="scroll-mt-24">
          {children}
        </h3>
      );
    },
    pre: ({ children }) => (
      <CodeBlockFrame onAskTutorSnippet={onAskTutorSnippet}>{children}</CodeBlockFrame>
    )
  };

  useEffect(() => {
    if (!onAskTutorSnippet) {
      return;
    }

    const handleSelectionCheck = () => {
      const article = articleRef.current;
      const selection = window.getSelection();
      if (!article || !selection || selection.rangeCount === 0 || selection.isCollapsed) {
        setPopover((current) => (current === null ? current : null));
        return;
      }

      const range = selection.getRangeAt(0);
      if (!article.contains(range.commonAncestorContainer)) {
        setPopover((current) => (current === null ? current : null));
        return;
      }

      const text = selection.toString().trim().slice(0, 1500);
      if (text.length < 10) {
        setPopover((current) => (current === null ? current : null));
        return;
      }

      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setPopover(null);
        return;
      }

      const clampedLeft = Math.min(
        window.innerWidth - 160,
        Math.max(160, rect.left + rect.width / 2)
      );
      const clampedTop = Math.max(64, rect.top - 10);

      setPopover({
        text,
        top: clampedTop,
        left: clampedLeft
      });
    };

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-tutor-selection-popover]')) {
        return;
      }
      setPopover((current) => (current === null ? current : null));
    };

    const handleScroll = () =>
      setPopover((current) => (current === null ? current : null));

    document.addEventListener('mouseup', handleSelectionCheck);
    document.addEventListener('keyup', handleSelectionCheck);
    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      document.removeEventListener('mouseup', handleSelectionCheck);
      document.removeEventListener('keyup', handleSelectionCheck);
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [onAskTutorSnippet]);

  function triggerQuickAction(prompt: string) {
    if (!popover || !onAskTutorSnippet) {
      return;
    }
    const snippet = popover.text;
    setPopover(null);
    window.getSelection()?.removeAllRanges();
    onAskTutorSnippet(snippet, prompt);
  }

  return (
    <>
      <article ref={articleRef} className="editorial-prose">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[rehypeSanitize]}
          components={components}
        >
          {content}
        </ReactMarkdown>
      </article>

      {popover && onAskTutorSnippet && (
        <div
          data-tutor-selection-popover=""
          style={{ top: popover.top, left: popover.left }}
          className="fixed z-50 flex -translate-x-1/2 -translate-y-full items-center gap-1 rounded-xl border border-black/12 bg-[#fdfcf9] p-1 shadow-[0_8px_24px_rgba(26,25,23,0.12)] dark:border-white/12 dark:bg-[#1b1d20]"
        >
          <span className="inline-flex items-center gap-1 px-2 text-xs font-medium text-[#1d4ed8] dark:text-[#93c5fd]">
            <MessageSquareText className="h-3.5 w-3.5" strokeWidth={1.5} />
            Ask tutor
          </span>
          <button
            type="button"
            onClick={() => triggerQuickAction('Explain the highlighted snippet clearly.')}
            className="cursor-pointer rounded-lg px-2 py-1 text-xs font-medium text-[#57534e] transition-colors hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]"
          >
            Explain
          </button>
          <button
            type="button"
            onClick={() =>
              triggerQuickAction('Give a concrete code example of the highlighted snippet.')
            }
            className="cursor-pointer rounded-lg px-2 py-1 text-xs font-medium text-[#57534e] transition-colors hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]"
          >
            Example
          </button>
          <button
            type="button"
            onClick={() =>
              triggerQuickAction('What edge cases or failure modes apply to the highlighted snippet?')
            }
            className="cursor-pointer rounded-lg px-2 py-1 text-xs font-medium text-[#57534e] transition-colors hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]"
          >
            Edge cases
          </button>
        </div>
      )}
    </>
  );
});
