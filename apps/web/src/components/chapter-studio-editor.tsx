'use client';

import type { CourseStatus } from '@tool-school/shared';
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea
} from '@tool-school/ui';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  FileText,
  FlaskConical,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useDeferredValue,
  useEffect,
  useState,
  type ChangeEvent,
  type KeyboardEvent
} from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import type { StudioChapterRecord, StudioCourseRecord } from '@/lib/api-types';
import { getIndexStatusVariant } from '@/lib/format';
import { MarkdownRenderer } from './markdown-renderer';

const CourseSettingsDialog = dynamic(
  () =>
    import('./course-settings-dialog').then((mod) => ({
      default: mod.CourseSettingsDialog
    })),
  { ssr: false }
);

const StudioLabsManager = dynamic(
  () =>
    import('./studio-labs-manager').then((mod) => ({
      default: mod.StudioLabsManager
    })),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 animate-pulse rounded-xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/50" />
    )
  }
);

export function ChapterStudioEditor({
  initialCourse,
  initialChapters
}: {
  initialCourse: StudioCourseRecord;
  initialChapters: StudioChapterRecord[];
}) {
  const router = useRouter();
  const [course, setCourse] = useState(initialCourse);
  const [chapters, setChapters] = useState(initialChapters);
  const [workspaceSection, setWorkspaceSection] = useState<'chapters' | 'labs'>('chapters');
  const [selectedId, setSelectedId] = useState<string | null>(initialChapters[0]?.id ?? null);

  const selectedChapter = chapters.find((item) => item.id === selectedId) ?? null;

  const [title, setTitle] = useState(selectedChapter?.title ?? '');
  const [slug, setSlug] = useState(selectedChapter?.slug ?? '');
  const [contentMd, setContentMd] = useState(selectedChapter?.contentMd ?? '');
  const deferredContentMd = useDeferredValue(contentMd);
  const [isFreePreview, setIsFreePreview] = useState(selectedChapter?.isFreePreview ?? false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [pendingDeleteChapter, setPendingDeleteChapter] =
    useState<StudioChapterRecord | null>(null);
  const [isDeletingChapter, setIsDeletingChapter] = useState(false);

  const isDirty = Boolean(
    selectedChapter &&
      (title !== selectedChapter.title ||
        slug !== selectedChapter.slug ||
        contentMd !== selectedChapter.contentMd ||
        isFreePreview !== selectedChapter.isFreePreview)
  );

  const hasIndexingChapters = chapters.some((item) => item.indexStatus === 'INDEXING');

  useEffect(() => {
    if (!hasIndexingChapters) {
      return;
    }

    const timer = setInterval(() => {
      void apiClientFetch<{
        course: StudioCourseRecord;
        chapters: StudioChapterRecord[];
      }>(`/api/studio/courses/${course.id}`)
        .then((fresh) => {
          setChapters(fresh.chapters);
        })
        .catch(() => undefined);
    }, 2000);

    return () => clearInterval(timer);
  }, [course.id, hasIndexingChapters]);

  function selectChapter(chapter: StudioChapterRecord) {
    setSelectedId(chapter.id);
    setTitle(chapter.title);
    setSlug(chapter.slug);
    setContentMd(chapter.contentMd);
    setIsFreePreview(chapter.isFreePreview);
    setStatusMessage(null);
    setErrorMessage(null);
  }

  function createUniqueChapterSlug(baseIndex: number): string {
    const existing = new Set(chapters.map((item) => item.slug));
    let candidate = `chapter-${baseIndex}`;
    let counter = baseIndex;
    while (existing.has(candidate)) {
      counter += 1;
      candidate = `chapter-${counter}`;
    }
    return candidate;
  }

  async function handleToggleCourseStatus(nextStatus: CourseStatus) {
    setErrorMessage(null);
    try {
      const response = await apiClientFetch<{ course: StudioCourseRecord }>(
        `/api/studio/courses/${course.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus })
        }
      );
      setCourse(response.course);
      setStatusMessage(`Course status updated to ${nextStatus}.`);
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof ClientApiError ? error.message : 'Status update failed.');
    }
  }

  async function handleAddChapter() {
    setErrorMessage(null);
    const nextIndex = chapters.length + 1;
    try {
      const response = await apiClientFetch<{ chapter: StudioChapterRecord }>(
        `/api/studio/courses/${course.id}/chapters`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: `Chapter ${nextIndex}: New Lesson`,
            slug: createUniqueChapterSlug(nextIndex),
            contentMd: `# Chapter ${nextIndex}\n\nWrite your technical playbook content in Markdown.`,
            isFreePreview: false
          })
        }
      );
      const updatedList = [...chapters, response.chapter];
      setChapters(updatedList);
      selectChapter(response.chapter);
      setStatusMessage('Chapter created and queued for RAG indexing.');
    } catch (error) {
      setErrorMessage(error instanceof ClientApiError ? error.message : 'Failed to create chapter.');
    }
  }

  async function handleSaveChapter() {
    if (!selectedChapter) {
      return;
    }
    setIsSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const response = await apiClientFetch<{ chapter: StudioChapterRecord }>(
        `/api/studio/courses/${course.id}/chapters/${selectedChapter.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            title,
            slug,
            contentMd,
            isFreePreview
          })
        }
      );
      setChapters((prev) =>
        prev.map((item) => (item.id === response.chapter.id ? response.chapter : item))
      );
      setStatusMessage('Chapter saved and queued for RAG indexing.');
    } catch (error) {
      setErrorMessage(error instanceof ClientApiError ? error.message : 'Failed to save chapter.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleManualReindex(chapterId: string) {
    setErrorMessage(null);
    try {
      const response = await apiClientFetch<{ chapter: StudioChapterRecord }>(
        `/api/studio/courses/${course.id}/chapters/${chapterId}/reindex`,
        { method: 'POST' }
      );
      setChapters((prev) =>
        prev.map((item) => (item.id === response.chapter.id ? response.chapter : item))
      );
      setStatusMessage('Chapter queued for background RAG indexing.');
    } catch (error) {
      setErrorMessage(error instanceof ClientApiError ? error.message : 'Re-index failed.');
    }
  }

  async function handleDeleteChapter(chapterId: string) {
    setIsDeletingChapter(true);
    setErrorMessage(null);
    try {
      await apiClientFetch(`/api/studio/courses/${course.id}/chapters/${chapterId}`, {
        method: 'DELETE'
      });
      const remaining = chapters.filter((item) => item.id !== chapterId);
      setChapters(remaining);
      setPendingDeleteChapter(null);
      if (selectedId === chapterId) {
        const fallback = remaining[0];
        if (fallback) {
          selectChapter(fallback);
        } else {
          setSelectedId(null);
        }
      }
      setStatusMessage('Chapter deleted.');
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Failed to delete chapter.'
      );
    } finally {
      setIsDeletingChapter(false);
    }
  }

  async function handleRemovePdf() {
    if (!selectedChapter?.pdfKey) {
      return;
    }
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const updated = await apiClientFetch<{ chapter: StudioChapterRecord }>(
        `/api/studio/courses/${course.id}/chapters/${selectedChapter.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ pdfKey: null })
        }
      );
      setChapters((prev) =>
        prev.map((item) => (item.id === updated.chapter.id ? updated.chapter : item))
      );
      setStatusMessage('Detached PDF and queued chapter for RAG re-indexing.');
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to detach PDF.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  function handleEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (!isSaving && selectedChapter) {
        void handleSaveChapter();
      }
    }
  }

  async function handleReorder(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= chapters.length) {
      return;
    }

    const nextOrder = [...chapters];
    const current = nextOrder[index];
    const target = nextOrder[targetIndex];
    if (!current || !target) {
      return;
    }

    nextOrder[index] = target;
    nextOrder[targetIndex] = current;
    setChapters(nextOrder);

    try {
      const response = await apiClientFetch<{ chapters: StudioChapterRecord[] }>(
        `/api/studio/courses/${course.id}/chapters/reorder`,
        {
          method: 'PUT',
          body: JSON.stringify({
            chapterIds: nextOrder.map((item) => item.id)
          })
        }
      );
      setChapters(response.chapters);
    } catch (error) {
      setErrorMessage(error instanceof ClientApiError ? error.message : 'Failed to reorder chapters.');
    }
  }

  async function handlePdfUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !selectedChapter) {
      return;
    }

    setIsUploadingPdf(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const presigned = await apiClientFetch<{
        uploadUrl: string;
        pdfKey: string;
      }>(`/api/studio/courses/${course.id}/chapters/${selectedChapter.id}/upload-url`, {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          contentType: 'application/pdf',
          fileSizeBytes: file.size
        })
      });

      const putResponse = await fetch(presigned.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/pdf' },
        body: file
      });

      if (!putResponse.ok) {
        throw new Error(`Direct storage upload failed (${putResponse.status})`);
      }

      const updated = await apiClientFetch<{ chapter: StudioChapterRecord }>(
        `/api/studio/courses/${course.id}/chapters/${selectedChapter.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ pdfKey: presigned.pdfKey })
        }
      );

      setChapters((prev) =>
        prev.map((item) => (item.id === updated.chapter.id ? updated.chapter : item))
      );
      setStatusMessage(`Uploaded ${file.name} directly to storage and queued RAG indexing.`);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'PDF upload failed.'
      );
    } finally {
      setIsUploadingPdf(false);
      event.target.value = '';
    }
  }

  const previewHref = selectedChapter
    ? `/learn/${course.slug}/${selectedChapter.slug}`
    : `/learn/${course.slug}`;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-4 dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/studio">
              <ArrowLeft className="h-4 w-4" />
              Studio
            </Link>
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                {course.title}
              </h1>
              <Badge variant={course.status === 'PUBLISHED' ? 'success' : 'neutral'}>
                {course.status}
              </Badge>
            </div>
            <p className="font-mono text-xs text-zinc-500">/{course.slug}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CourseSettingsDialog
            course={course}
            onCourseUpdated={(updated) => {
              setCourse(updated);
              setStatusMessage('Course settings updated.');
            }}
          />
          <Button variant="outline" size="sm" asChild>
            <Link href={previewHref}>Preview Reader</Link>
          </Button>
          {course.status === 'PUBLISHED' ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleToggleCourseStatus('DRAFT')}
            >
              Unpublish to Draft
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={() => void handleToggleCourseStatus('PUBLISHED')}
            >
              Publish Course
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => setWorkspaceSection('chapters')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              workspaceSection === 'chapters'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Chapters ({chapters.length})
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceSection('labs')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              workspaceSection === 'labs'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Hands-On Labs &amp; Review Queue
          </button>
        </div>
      </div>

      {workspaceSection === 'labs' ? (
        <StudioLabsManager courseId={course.id} chapters={chapters} />
      ) : (
      <>
      {statusMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {errorMessage}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <aside className="lg:col-span-4 xl:col-span-3">
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Chapters & Indexing
              </h2>
              <Button size="sm" variant="outline" onClick={() => void handleAddChapter()}>
                <Plus className="h-3.5 w-3.5" />
                Add
              </Button>
            </div>

            <div className="flex flex-col gap-2">
              {chapters.map((chapter, index) => {
                const isSelected = chapter.id === selectedId;
                return (
                  <div
                    key={chapter.id}
                    className={`rounded-lg border p-3 transition-colors ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/50 dark:border-indigo-400 dark:bg-indigo-500/10'
                        : 'border-zinc-200 bg-white hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectChapter(chapter)}
                      className="w-full cursor-pointer text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-zinc-400">
                          {String(chapter.position).padStart(2, '0')}
                        </span>
                        <Badge variant={getIndexStatusVariant(chapter.indexStatus)}>
                          {chapter.indexStatus} · {chapter.chunkCount}
                        </Badge>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {chapter.title}
                      </p>
                    </button>

                    <div className="mt-2.5 flex items-center justify-between border-t border-zinc-100 pt-2 dark:border-zinc-800">
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          disabled={index === 0}
                          onClick={() => void handleReorder(index, -1)}
                          aria-label="Move chapter up"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          disabled={index === chapters.length - 1}
                          onClick={() => void handleReorder(index, 1)}
                          aria-label="Move chapter down"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          onClick={() => void handleManualReindex(chapter.id)}
                          aria-label="Re-index chapter for AI"
                        >
                          <RefreshCw className="h-3 w-3" />
                        </Button>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-rose-600"
                        onClick={() => setPendingDeleteChapter(chapter)}
                        aria-label="Delete chapter"
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </aside>

        <section className="lg:col-span-8 xl:col-span-9">
          {!selectedChapter ? (
            <Card className="p-12 text-center">
              <p className="text-sm text-zinc-500">
                Select a chapter or click &quot;Add&quot; to begin writing.
              </p>
            </Card>
          ) : (
            <Card className="p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    Chapter Title
                  </label>
                  <Input
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    Chapter Slug
                  </label>
                  <Input
                    value={slug}
                    onChange={(event) => setSlug(event.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex items-center gap-3">
                  <Switch
                    id="free-preview"
                    checked={isFreePreview}
                    onCheckedChange={setIsFreePreview}
                  />
                  <label
                    htmlFor="free-preview"
                    className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Allow Guest Free Preview
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {isDirty && <Badge variant="neutral">Unsaved edits</Badge>}
                  {selectedChapter.pdfKey && (
                    <span className="inline-flex items-center gap-1">
                      <Badge variant="success">
                        <FileText className="h-3 w-3" />
                        PDF Attached
                      </Badge>
                      <button
                        type="button"
                        aria-label="Detach PDF from chapter"
                        disabled={isSaving}
                        onClick={() => void handleRemovePdf()}
                        className="cursor-pointer rounded p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-rose-600 dark:hover:bg-zinc-800 dark:hover:text-rose-400"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleManualReindex(selectedChapter.id)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Re-index AI
                  </Button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                    <Upload className="h-3.5 w-3.5" />
                    {isUploadingPdf ? 'Uploading PDF...' : 'Upload PDF'}
                    <input
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      disabled={isUploadingPdf}
                      onChange={(event) => void handlePdfUpload(event)}
                    />
                  </label>
                  <Button
                    size="sm"
                    disabled={isSaving}
                    onClick={() => void handleSaveChapter()}
                  >
                    <Save className="h-3.5 w-3.5" />
                    {isSaving ? 'Saving...' : 'Save Chapter'}
                  </Button>
                </div>
              </div>

              <div className="mt-5">
                <Tabs defaultValue="split">
                  <TabsList>
                    <TabsTrigger value="split">Split Editor</TabsTrigger>
                    <TabsTrigger value="write">Markdown Only</TabsTrigger>
                    <TabsTrigger value="preview">Sanitized Preview</TabsTrigger>
                  </TabsList>

                  <TabsContent value="split">
                    <div className="grid gap-4 xl:grid-cols-2">
                      <Textarea
                        value={contentMd}
                        onKeyDown={handleEditorKeyDown}
                        onChange={(event) => setContentMd(event.target.value)}
                        className="min-h-120 font-mono text-xs leading-relaxed"
                      />
                      <div className="min-h-120 overflow-y-auto rounded-lg border border-zinc-200 bg-[#FAFAFA] p-5 dark:border-zinc-800 dark:bg-zinc-950">
                        <MarkdownRenderer content={deferredContentMd} />
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="write">
                    <Textarea
                      value={contentMd}
                      onKeyDown={handleEditorKeyDown}
                      onChange={(event) => setContentMd(event.target.value)}
                      className="min-h-130 font-mono text-xs leading-relaxed"
                    />
                  </TabsContent>

                  <TabsContent value="preview">
                    <div className="min-h-130 rounded-lg border border-zinc-200 bg-[#FAFAFA] p-6 dark:border-zinc-800 dark:bg-zinc-950">
                      <MarkdownRenderer content={deferredContentMd} />
                    </div>
                  </TabsContent>
                </Tabs>
              </div>
            </Card>
          )}
        </section>
      </div>
      </>
      )}

      <Dialog
        open={Boolean(pendingDeleteChapter)}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDeleteChapter(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete chapter?</DialogTitle>
            <DialogDescription>
              This permanently removes{' '}
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {pendingDeleteChapter?.title}
              </span>{' '}
              along with its AI vector chunks, Q&amp;A thread, and learner progress records.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setPendingDeleteChapter(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isDeletingChapter || !pendingDeleteChapter}
              onClick={() =>
                pendingDeleteChapter
                  ? void handleDeleteChapter(pendingDeleteChapter.id)
                  : undefined
              }
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              {isDeletingChapter ? 'Deleting...' : 'Delete Permanently'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}