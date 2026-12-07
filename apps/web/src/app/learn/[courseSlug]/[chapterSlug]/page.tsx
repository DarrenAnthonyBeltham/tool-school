import { notFound } from 'next/navigation';
import { LearningSpaceClient } from '@/components/learning-space-client';
import { apiAuthServerFetch, getServerSession } from '@/lib/api-server';
import type { LearnWorkspaceResponse } from '@/lib/api-types';

export default async function LearnChapterPage({
  params
}: {
  params: Promise<{ courseSlug: string; chapterSlug: string }>;
}) {
  const { courseSlug, chapterSlug } = await params;

  const [user, workspace] = await Promise.all([
    getServerSession(),
    apiAuthServerFetch<LearnWorkspaceResponse>(`/api/learn/${courseSlug}`)
  ]);

  if (!workspace) {
    notFound();
  }

  const chapterExists = workspace.chapters.some((item) => item.slug === chapterSlug);
  if (!chapterExists) {
    notFound();
  }

  return (
    <LearningSpaceClient
      workspace={workspace}
      initialChapterSlug={chapterSlug}
      isAuthenticated={Boolean(user)}
    />
  );
}