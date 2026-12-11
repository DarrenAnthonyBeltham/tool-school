import { notFound } from 'next/navigation';
import { LearningSpaceClient } from '@/components/learning-space-client';
import { apiAuthServerFetch, getServerSession } from '@/lib/api-server';
import type { LearnWorkspaceResponse } from '@/lib/api-types';

export default async function LearnChapterPage({
  params,
  searchParams
}: {
  params: Promise<{ courseSlug: string; chapterSlug: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { courseSlug, chapterSlug } = await params;
  const query = await searchParams;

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
      initialView={query.view === 'labs' ? 'labs' : 'chapters'}
      isAuthenticated={Boolean(user)}
    />
  );
}