'use client';

import {
  COURSE_CATEGORIES,
  COURSE_LEVELS,
  courseLevelSchema,
  type CourseLevel
} from '@tool-school/shared';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea
} from '@tool-school/ui';
import { Archive, Settings } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import type { StudioCourseRecord } from '@/lib/api-types';
import { formatCourseLevel } from '@/lib/format';

export function CourseSettingsDialog({
  course,
  onCourseUpdated
}: {
  course: StudioCourseRecord;
  onCourseUpdated: (updated: StudioCourseRecord) => void;
}) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState(course.title);
  const [slug, setSlug] = useState(course.slug);
  const [summary, setSummary] = useState(course.summary);
  const [category, setCategory] = useState(course.category);
  const [level, setLevel] = useState<CourseLevel>(course.level);
  const [priceIdr, setPriceIdr] = useState(String(course.priceIdr));
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setTitle(course.title);
    setSlug(course.slug);
    setSummary(course.summary);
    setCategory(course.category);
    setLevel(course.level);
    setPriceIdr(String(course.priceIdr));
    setConfirmArchive(false);
    setErrorMessage(null);
  }, [course, isOpen]);

  async function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const parsedPrice = Number(priceIdr);
    if (priceIdr.trim() === '' || !Number.isInteger(parsedPrice) || parsedPrice < 0) {
      setErrorMessage('Please enter a valid non-negative price in IDR.');
      return;
    }

    setIsSaving(true);
    try {
      const previousSlug = course.slug;
      const response = await apiClientFetch<{ course: StudioCourseRecord }>(
        `/api/studio/courses/${course.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            title: title.trim(),
            slug: slug.trim(),
            summary: summary.trim(),
            category,
            level,
            priceIdr: parsedPrice
          })
        }
      );

      onCourseUpdated(response.course);
      setIsOpen(false);
      if (response.course.slug !== previousSlug) {
        router.replace(`/studio/courses/${response.course.slug}`);
      } else {
        router.refresh();
      }
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to save course settings.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleArchiveCourse() {
    setIsArchiving(true);
    setErrorMessage(null);
    try {
      const response = await apiClientFetch<{ course: StudioCourseRecord }>(
        `/api/studio/courses/${course.id}`,
        {
          method: 'DELETE'
        }
      );
      onCourseUpdated(response.course);
      setIsOpen(false);
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to archive course.'
      );
    } finally {
      setIsArchiving(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Settings className="h-3.5 w-3.5" />
          Course Settings
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Course Settings</DialogTitle>
          <DialogDescription>
            Update metadata, pricing, canonical slug, or archive this playbook from the public
            catalog.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(event) => void handleSaveSettings(event)} className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="edit-course-title" className="text-xs font-medium">
              Title
            </label>
            <Input
              id="edit-course-title"
              required
              minLength={5}
              maxLength={160}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="edit-course-slug" className="text-xs font-medium">
              Canonical URL Slug
            </label>
            <Input
              id="edit-course-slug"
              required
              minLength={3}
              maxLength={120}
              value={slug}
              onChange={(event) => setSlug(event.target.value)}
              className="font-mono text-xs"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="edit-course-summary" className="text-xs font-medium">
              Summary
            </label>
            <Textarea
              id="edit-course-summary"
              required
              minLength={20}
              maxLength={2000}
              rows={3}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium">Category</label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger aria-label="Course category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from(new Set([...COURSE_CATEGORIES, category])).map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium">Difficulty</label>
              <Select
                value={level}
                onValueChange={(value) => {
                  const parsed = courseLevelSchema.safeParse(value);
                  if (parsed.success) {
                    setLevel(parsed.data);
                  }
                }}
              >
                <SelectTrigger aria-label="Course difficulty">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COURSE_LEVELS.map((item) => (
                    <SelectItem key={item} value={item}>
                      {formatCourseLevel(item)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="edit-course-price" className="text-xs font-medium">
              Price (IDR — set 0 for a free starter course)
            </label>
            <Input
              id="edit-course-price"
              type="number"
              min={0}
              required
              value={priceIdr}
              onChange={(event) => setPriceIdr(event.target.value)}
            />
          </div>

          {errorMessage && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {errorMessage}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            {course.status !== 'ARCHIVED' ? (
              confirmArchive ? (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isArchiving}
                    onClick={() => void handleArchiveCourse()}
                    className="border-rose-300 text-rose-600 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-400"
                  >
                    {isArchiving ? 'Archiving...' : 'Confirm Archive'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmArchive(false)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmArchive(true)}
                  className="text-rose-600 hover:text-rose-700 dark:text-rose-400"
                >
                  <Archive className="h-3.5 w-3.5" />
                  Archive Course
                </Button>
              )
            ) : (
              <span className="text-xs text-zinc-500">Status: ARCHIVED</span>
            )}

            <Button type="submit" size="sm" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save Settings'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
