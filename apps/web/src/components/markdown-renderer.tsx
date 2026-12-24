'use client';

import { Sparkles } from 'lucide-react';
import {
  Children,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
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

  const components = useMemo<Components>(
    () => ({
      h1: ({ children }) => {
        const id = slugifyHeading(getNodeText(children));
        return (
          <h1 id={id || undefined} className="scroll-mt-20">
            {children}
          </h1>
        );
      },
      h2: ({ children }) => {
        const id = slugifyHeading(getNodeText(children));
        return (
          <h2 id={id || undefined} className="scroll-mt-20">
            {children}
          </h2>
        );
      },
      h3: ({ children }) => {
        const id = slugifyHeading(getNodeText(children));
        return (
          <h3 id={id || undefined} className="scroll-mt-20">
            {children}
          </h3>
        );
      }
    }),
    []
  );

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
          className="fixed z-50 flex -translate-x-1/2 -translate-y-full items-center gap-1 rounded-xl border border-zinc-200 bg-white p-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
        >
          <span className="inline-flex items-center gap-1 px-2 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
            <Sparkles className="h-3 w-3" />
            Ask Tutor
          </span>
          <button
            type="button"
            onClick={() => triggerQuickAction('Explain the highlighted snippet clearly.')}
            className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-indigo-50 hover:text-indigo-700 dark:text-zinc-200 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
          >
            Explain
          </button>
          <button
            type="button"
            onClick={() =>
              triggerQuickAction('Give a concrete code example of the highlighted snippet.')
            }
            className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-indigo-50 hover:text-indigo-700 dark:text-zinc-200 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
          >
            Example
          </button>
          <button
            type="button"
            onClick={() =>
              triggerQuickAction('What edge cases or failure modes apply to the highlighted snippet?')
            }
            className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-indigo-50 hover:text-indigo-700 dark:text-zinc-200 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-300"
          >
            Edge cases
          </button>
        </div>
      )}
    </>
  );
});
