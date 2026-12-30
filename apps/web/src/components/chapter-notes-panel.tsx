'use client';

import { Badge, Button, Card, Textarea } from '@tool-school/ui';
import { ChevronDown, ChevronUp, Download, Eye, NotebookPen, Pencil, Save } from 'lucide-react';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import { MarkdownRenderer } from './markdown-renderer';

export function ChapterNotesPanel({
  courseSlug,
  courseTitle,
  chapterId,
  chapterSlug,
  chapterTitle,
  chapterPosition,
  initialNoteMd,
  onNoteSaved
}: {
  courseSlug: string;
  courseTitle: string;
  chapterId: string;
  chapterSlug: string;
  chapterTitle: string;
  chapterPosition: number;
  initialNoteMd: string;
  onNoteSaved: (chapterId: string, noteMd: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(Boolean(initialNoteMd.trim()));
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const [draft, setDraft] = useState(initialNoteMd);
  const [savedSnapshot, setSavedSnapshot] = useState(initialNoteMd);
  const [isSaving, setIsSaving] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    setDraft(initialNoteMd);
    setSavedSnapshot(initialNoteMd);
  }, [initialNoteMd]);

  useEffect(() => {
    setIsOpen(Boolean(initialNoteMd.trim()));
    setStatusText(null);
    setErrorText(null);
    // Reset banner & panel open state only when switching chapters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId]);

  const isDirty = draft !== savedSnapshot;

  async function handleSave() {
    setIsSaving(true);
    setErrorText(null);
    setStatusText(null);

    try {
      await apiClientFetch(
        `/api/learn/${encodeURIComponent(courseSlug)}/chapters/${chapterId}/note`,
        {
          method: 'PUT',
          body: JSON.stringify({ contentMd: draft })
        }
      );
      setSavedSnapshot(draft);
      onNoteSaved(chapterId, draft);
      setStatusText('Saved to your personal study notebook.');
    } catch (error) {
      setErrorText(
        error instanceof ClientApiError ? error.message : 'Unable to save chapter notes.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (!isSaving) {
        void handleSave();
      }
    }
  }

  function handleExportMarkdown() {
    const header = [
      `# ${courseTitle}`,
      `## Chapter ${String(chapterPosition).padStart(2, '0')}: ${chapterTitle}`,
      '',
      draft.trim() || '_No notes recorded yet._',
      ''
    ].join('\n');

    const blob = new Blob([header], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${courseSlug}-ch${String(chapterPosition).padStart(2, '0')}-${chapterSlug}-notes.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <Card className="mt-8 overflow-hidden">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
      >
        <div className="flex flex-wrap items-center gap-2">
          <NotebookPen className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Personal Study Notes
          </span>
          {savedSnapshot.trim().length > 0 && <Badge variant="accent">Saved</Badge>}
          {isDirty && <Badge variant="neutral">Unsaved changes</Badge>}
        </div>
        <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
          {isOpen ? (
            <>
              Hide
              <ChevronUp className="h-4 w-4" />
            </>
          ) : (
            <>
              Open Notebook
              <ChevronDown className="h-4 w-4" />
            </>
          )}
        </span>
      </button>

      {isOpen && (
        <div className="space-y-3 border-t border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Note editor mode"
              className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <button
                type="button"
                onClick={() => setMode('write')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  mode === 'write'
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400'
                }`}
              >
                <Pencil className="h-3 w-3" />
                Write Markdown
              </button>
              <button
                type="button"
                onClick={() => setMode('preview')}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  mode === 'preview'
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400'
                }`}
              >
                <Eye className="h-3 w-3" />
                Preview
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!draft.trim()}
                onClick={handleExportMarkdown}
              >
                <Download className="h-3.5 w-3.5" />
                Export .md
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isSaving || !isDirty}
                onClick={() => void handleSave()}
              >
                <Save className="h-3.5 w-3.5" />
                {isSaving ? 'Saving...' : 'Save Note'}
              </Button>
            </div>
          </div>

          {mode === 'write' ? (
            <Textarea
              rows={5}
              value={draft}
              onKeyDown={handleKeyDown}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Jot down architecture takeaways, SQL snippets, or interview reminders in Markdown (Ctrl/Cmd + S to save)..."
              className="font-mono text-xs leading-relaxed"
            />
          ) : (
            <div className="min-h-32 rounded-lg border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-950">
              {draft.trim() ? (
                <MarkdownRenderer content={draft} />
              ) : (
                <p className="text-xs text-zinc-500">Nothing written yet.</p>
              )}
            </div>
          )}

          {statusText && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400">{statusText}</p>
          )}
          {errorText && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{errorText}</p>
          )}
        </div>
      )}
    </Card>
  );
}
