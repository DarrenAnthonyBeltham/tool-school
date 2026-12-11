import { notFound, redirect } from 'next/navigation';
import { LearningSpaceClient } from '@/components/learning-space-client';
import { apiAuthServerFetch, getServerSession } from '@/lib/api-server';
import type { LearnWorkspaceResponse } from '@/lib/api-types';

export default async function LearnCourseRedirectPage({
  params,
  searchParams
}: {
  params: Promise<{ courseSlug: string }>;
  searchParams: Promise<{ chapter?: string }>;
}) {
  const { courseSlug } = await params;
  const query = await searchParams;

  const [user, workspace] = await Promise.all([
    getServerSession(),
    apiAuthServerFetch<LearnWorkspaceResponse>(`/api/learn/${courseSlug}`)
  ]);

  if (!workspace) {
    notFound();
  }

  const firstIncompleteChapter = workspace.chapters.find(
    (item) => item.canRead && !item.isCompleted
  );
  const allChaptersComplete =
    workspace.chapters.length > 0 &&
    workspace.chapters.every((item) => item.isCompleted);
  const hasIncompleteLabs =
    (workspace.labs?.length ?? 0) > 0 &&
    (workspace.labs ?? []).some((lab) => lab.submission?.status !== 'PASSED');

  const targetChapter =
    (query.chapter
      ? workspace.chapters.find((item) => item.slug === query.chapter)
      : undefined) ??
    firstIncompleteChapter ??
    workspace.chapters[0];

  if (targetChapter) {
    const viewSuffix =
      !query.chapter && allChaptersComplete && hasIncompleteLabs ? '?view=labs' : '';
    redirect(`/learn/${workspace.course.slug}/${targetChapter.slug}${viewSuffix}`);
  }

  return (
    <LearningSpaceClient
      workspace={workspace}
      isAuthenticated={Boolean(user)}
    />
  );
}