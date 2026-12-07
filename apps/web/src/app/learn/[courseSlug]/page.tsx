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

  const targetChapter =
    (query.chapter
      ? workspace.chapters.find((item) => item.slug === query.chapter)
      : undefined) ?? workspace.chapters[0];

  if (targetChapter) {
    redirect(`/learn/${workspace.course.slug}/${targetChapter.slug}`);
  }

  return (
    <LearningSpaceClient
      workspace={workspace}
      isAuthenticated={Boolean(user)}
    />
  );
}