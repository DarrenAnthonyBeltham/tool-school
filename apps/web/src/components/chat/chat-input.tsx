'use client';

import type { AiStudyMode, ChatQuizStatus } from '@tool-school/shared';
import { Button } from '@tool-school/ui';
import { ArrowUp, ShieldCheck, Square, TextQuote, X } from 'lucide-react';
import { useId, useRef, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';

export function ChatInput({
  value,
  onChange,
  onSubmit,
  onStop,
  isStreaming,
  studyMode,
  selectedSnippet,
  onClearSnippet,
  quizStatus
}: {
  value: string;
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onStop: () => void;
  isStreaming: boolean;
  studyMode: AiStudyMode;
  selectedSnippet: string | null;
  onClearSnippet: () => void;
  quizStatus?: ChatQuizStatus;
}) {
  const inputId = useId();
  const formRef = useRef<HTMLFormElement | null>(null);

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
        return;
      }
      if (!isStreaming && value.trim().length > 0) {
        formRef.current?.requestSubmit();
      }
    }
  }

  const placeholder =
    quizStatus === 'in_progress'
      ? 'Ask about the concept (no spoilers)...'
      : studyMode === 'ARCHITECT'
        ? 'Ask about trade-offs or failure modes...'
        : studyMode === 'INTERVIEW'
          ? 'Ask for an interview drill or review...'
          : 'Ask about this course...';

  return (
    <div className="border-t border-black/10 bg-[#fdfcf9] p-3 dark:border-white/10 dark:bg-[#1b1d20]">
      {quizStatus === 'in_progress' && (
        <div className="mb-2 inline-flex items-center gap-1.5 rounded-md border border-amber-700/20 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-200">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
          Quiz active · Socratic mode (answers protected)
        </div>
      )}

      {selectedSnippet && (
        <div className="mb-2 flex items-start justify-between gap-2 rounded-lg border border-[#1d4ed8]/20 bg-[#1d4ed8]/5 px-2.5 py-1.5 text-xs text-[#1a1917] dark:border-[#60a5fa]/25 dark:bg-[#60a5fa]/10 dark:text-[#eceae4]">
          <div className="flex min-w-0 items-start gap-1.5">
            <TextQuote
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1d4ed8] dark:text-[#60a5fa]"
              strokeWidth={1.5}
            />
            <span className="line-clamp-2 break-words">{selectedSnippet}</span>
          </div>
          <button
            type="button"
            aria-label="Remove attached snippet"
            onClick={onClearSnippet}
            className="cursor-pointer rounded p-0.5 text-[#6f6a63] transition-colors hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#848078] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      )}

      <form ref={formRef} onSubmit={onSubmit} className="flex items-end gap-2">
        <label htmlFor={inputId} className="sr-only">
          Ask the course tutor
        </label>
        <textarea
          id={inputId}
          rows={1}
          value={value}
          onChange={onChange}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={isStreaming}
          className="min-h-[2.375rem] max-h-32 w-full resize-none rounded-lg border border-black/10 bg-[#f8f6f1] px-3 py-2 text-xs leading-relaxed text-[#1a1917] placeholder:text-[#6f6a63] [field-sizing:content] focus:border-[#1d4ed8] focus:bg-[#fdfcf9] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/20 disabled:opacity-60 dark:border-white/10 dark:bg-[#151618] dark:text-[#eceae4] dark:placeholder:text-[#848078] dark:focus:border-[#60a5fa] dark:focus:bg-[#1b1d20] dark:focus:ring-[#60a5fa]/20"
        />
        {isStreaming ? (
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Stop generation"
            onClick={onStop}
            className="shrink-0"
          >
            <Square className="h-3.5 w-3.5" strokeWidth={1.5} />
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon"
            aria-label="Send message"
            disabled={value.trim().length === 0}
            className="shrink-0"
          >
            <ArrowUp className="h-4 w-4" strokeWidth={1.5} />
          </Button>
        )}
      </form>
    </div>
  );
}
