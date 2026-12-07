import { canAccessStudio } from '@tool-school/shared';
import { notFound, redirect } from 'next/navigation';
import { ChapterStudioEditor } from '@/components/chapter-studio-editor';
import { apiAuthServerFetch, getServerSession } from '@/lib/api-server';
import type { StudioChapterRecord, StudioCourseRecord } from '@/lib/api-types';

export default async function StudioCourseEditorPage({
  params
}: {
  params: Promise<{ courseSlug: string }>;
}) {
  const { courseSlug } = await params;
  const user = await getServerSession();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/studio/courses/${courseSlug}`)}`);
  }

  if (!canAccessStudio(user)) {
    redirect('/studio');
  }

  const data = await apiAuthServerFetch<{
    course: StudioCourseRecord;
    chapters: StudioChapterRecord[];
  }>(`/api/studio/courses/${courseSlug}`);

  if (!data) {
    notFound();
  }

  if (data.course.slug !== courseSlug) {
    redirect(`/studio/courses/${data.course.slug}`);
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <ChapterStudioEditor
        initialCourse={data.course}
        initialChapters={data.chapters}
      />
    </div>
  );
}