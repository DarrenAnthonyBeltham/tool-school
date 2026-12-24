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
    <div className="border-t border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
      {quizStatus === 'in_progress' && (
        <div className="mb-2 inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          <ShieldCheck className="h-3 w-3 shrink-0" />
          Quiz Active · Socratic Mode (answers protected)
        </div>
      )}

      {selectedSnippet && (
        <div className="mb-2 flex items-start justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-[11px] text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
          <div className="flex min-w-0 items-start gap-1.5">
            <TextQuote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span className="line-clamp-2 break-words">{selectedSnippet}</span>
          </div>
          <button
            type="button"
            aria-label="Remove attached snippet"
            onClick={onClearSnippet}
            className="cursor-pointer rounded p-0.5 text-indigo-500 hover:bg-indigo-100 hover:text-indigo-800 dark:hover:bg-indigo-500/20"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      <form ref={formRef} onSubmit={onSubmit} className="flex items-end gap-2">
        <label htmlFor={inputId} className="sr-only">
          Ask the AI Tutor
        </label>
        <textarea
          id={inputId}
          rows={1}
          value={value}
          onChange={onChange}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={isStreaming}
          className="min-h-[2.375rem] max-h-32 w-full resize-none rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 [field-sizing:content] focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:bg-zinc-950"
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
            <Square className="h-3.5 w-3.5" />
          </Button>
        ) : (
          <Button
            type="submit"
            size="icon"
            aria-label="Send message"
            disabled={value.trim().length === 0}
            className="shrink-0"
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
        )}
      </form>
    </div>
  );
}
