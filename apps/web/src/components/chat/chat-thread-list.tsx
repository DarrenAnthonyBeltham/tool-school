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
        <p className="px-1.5 font-mono text-[10px] font-medium uppercase tracking-wider text-zinc-400">
          {label}
        </p>
        {items.map((thread) => {
          const isActive = thread.id === activeThreadId;
          const isEditing = thread.id === editingId;

          if (isEditing) {
            return (
              <div
                key={thread.id}
                className="flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2 py-1 dark:border-indigo-500/50 dark:bg-zinc-900"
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
                  className="cursor-pointer rounded p-1 text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/10"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Cancel rename"
                  onClick={cancelRename}
                  className="cursor-pointer rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          }

          return (
            <div
              key={thread.id}
              className={`group flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
                isActive
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-900 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200'
                  : 'border-transparent text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectThread(thread.id)}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-60" />
                <span className="truncate font-medium">{thread.title}</span>
              </button>
              <span className="font-mono text-[10px] text-zinc-400 group-hover:hidden">
                {thread.messageCount}
              </span>
              <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
                <button
                  type="button"
                  disabled={isMutating}
                  aria-label={`Rename ${thread.title}`}
                  onClick={() => beginRename(thread)}
                  className="cursor-pointer rounded p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={isMutating}
                  aria-label={`Delete ${thread.title}`}
                  onClick={() => void onDeleteThread(thread.id)}
                  className="cursor-pointer rounded p-1 text-zinc-400 hover:bg-rose-100 hover:text-rose-700 dark:hover:bg-rose-500/20 dark:hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="max-h-64 space-y-3 overflow-y-auto border-b border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
          Saved Threads
        </span>
        <Button type="button" size="sm" variant="outline" onClick={onNewThread}>
          <Plus className="h-3.5 w-3.5" />
          New Chat
        </Button>
      </div>

      {isLoading ? (
        <p className="px-1.5 py-2 text-xs text-zinc-500 dark:text-zinc-400">
          Loading threads...
        </p>
      ) : threads.length === 0 ? (
        <p className="px-1.5 py-2 text-xs text-zinc-500 dark:text-zinc-400">
          No saved conversations yet. Ask a question to start one.
        </p>
      ) : (
        <div className="space-y-3">
          {renderGroup('Current Chapter', chapterThreads)}
          {renderGroup(
            chapterThreads.length > 0 ? 'Other Chapters' : 'Course Threads',
            otherThreads
          )}
        </div>
      )}
    </div>
  );
}
