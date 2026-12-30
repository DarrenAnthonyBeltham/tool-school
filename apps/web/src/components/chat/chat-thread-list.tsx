'use client';

import type { ChatThreadSummary } from '@tool-school/shared';
import { Button, Input } from '@tool-school/ui';
import { Check, MessageSquare, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';

export function ChatThreadList({
  threads,
  activeThreadId,
  activeChapterId,
  isLoading,
  isMutating,
  onSelectThread,
  onNewThread,
  onRenameThread,
  onDeleteThread
}: {
  threads: ChatThreadSummary[];
  activeThreadId: string | null;
  activeChapterId: string | null;
  isLoading: boolean;
  isMutating: boolean;
  onSelectThread: (threadId: string) => void;
  onNewThread: () => void;
  onRenameThread: (threadId: string, title: string) => Promise<unknown>;
  onDeleteThread: (threadId: string) => Promise<unknown>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const chapterThreads = activeChapterId
    ? threads.filter((thread) => thread.chapterId === activeChapterId)
    : [];
  const otherThreads = activeChapterId
    ? threads.filter((thread) => thread.chapterId !== activeChapterId)
    : threads;

  function beginRename(thread: ChatThreadSummary) {
    setEditingId(thread.id);
    setDraftTitle(thread.title);
  }

  function cancelRename() {
    setEditingId(null);
    setDraftTitle('');
  }

  async function commitRename(threadId: string) {
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      cancelRename();
      return;
    }
    await onRenameThread(threadId, trimmed);
    cancelRename();
  }

  function handleRenameKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
    threadId: string
  ) {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelRename();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
        return;
      }
      void commitRename(threadId);
    }
  }

  function renderGroup(label: string, items: ChatThreadSummary[]) {
    if (items.length === 0) {
      return null;
    }

    return (
      <div className="space-y-1">
        <p className="px-1.5 text-xs font-medium text-[#6f6a63] dark:text-[#848078]">
          {label}
        </p>
        {items.map((thread) => {
          const isActive = thread.id === activeThreadId;
          const isEditing = thread.id === editingId;

          if (isEditing) {
            return (
              <div
                key={thread.id}
                className="flex items-center gap-1 rounded-lg border border-[#1d4ed8]/40 bg-[#fdfcf9] px-2 py-1 dark:border-[#60a5fa]/40 dark:bg-[#1b1d20]"
              >
                <Input
                  value={draftTitle}
                  onChange={(event) => setDraftTitle(event.target.value)}
                  onKeyDown={(event) => handleRenameKeyDown(event, thread.id)}
                  aria-label="Rename conversation"
                  autoFocus
                  className="h-7 border-0 px-1 text-xs focus-visible:ring-0"
                />
                <button
                  type="button"
                  disabled={isMutating}
                  aria-label="Save title"
                  onClick={() => void commitRename(thread.id)}
                  className="cursor-pointer rounded p-1 text-emerald-700 transition-colors hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  aria-label="Cancel rename"
                  onClick={cancelRename}
                  className="cursor-pointer rounded p-1 text-[#6f6a63] transition-colors hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#848078] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            );
          }

          return (
            <div
              key={thread.id}
              className={`group flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
                isActive
                  ? 'border-[#1d4ed8]/25 bg-[#1d4ed8]/8 text-[#1a1917] dark:border-[#60a5fa]/30 dark:bg-[#60a5fa]/12 dark:text-[#eceae4]'
                  : 'border-transparent text-[#57534e] hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectThread(thread.id)}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
              >
                <MessageSquare
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isActive
                      ? 'text-[#1d4ed8] dark:text-[#60a5fa]'
                      : 'text-[#6f6a63] dark:text-[#848078]'
                  }`}
                  strokeWidth={1.5}
                />
                <span className="truncate font-medium">{thread.title}</span>
              </button>
              <span className="shrink-0 font-mono text-xs tabular-nums text-[#6f6a63] dark:text-[#848078]">
                {thread.messageCount}
              </span>
              <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                <button
                  type="button"
                  disabled={isMutating}
                  aria-label={`Rename ${thread.title}`}
                  onClick={() => beginRename(thread)}
                  className="cursor-pointer rounded p-1 text-[#6f6a63] transition-colors hover:bg-[#fdfcf9] hover:text-[#1a1917] dark:text-[#848078] dark:hover:bg-[#1b1d20] dark:hover:text-[#eceae4]"
                >
                  <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  disabled={isMutating}
                  aria-label={`Delete ${thread.title}`}
                  onClick={() => void onDeleteThread(thread.id)}
                  className="cursor-pointer rounded p-1 text-[#6f6a63] transition-colors hover:bg-rose-100 hover:text-rose-700 dark:text-[#848078] dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="max-h-64 space-y-3 overflow-y-auto border-b border-black/10 bg-[#f2efe9] p-3 dark:border-white/10 dark:bg-[#101113]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#1a1917] dark:text-[#eceae4]">
          Saved threads
        </span>
        <Button type="button" size="sm" variant="outline" onClick={onNewThread}>
          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
          New chat
        </Button>
      </div>

      {isLoading ? (
        <p className="px-1.5 py-2 text-xs text-[#6f6a63] dark:text-[#848078]">
          Loading threads...
        </p>
      ) : threads.length === 0 ? (
        <p className="px-1.5 py-2 text-xs text-[#6f6a63] dark:text-[#848078]">
          No saved conversations yet. Ask a question to start one.
        </p>
      ) : (
        <div className="space-y-3">
          {renderGroup('Current chapter', chapterThreads)}
          {renderGroup(
            chapterThreads.length > 0 ? 'Other chapters' : 'Course threads',
            otherThreads
          )}
        </div>
      )}
    </div>
  );
}
