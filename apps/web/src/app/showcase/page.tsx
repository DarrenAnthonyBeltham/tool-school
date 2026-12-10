import { Badge, Button, Card, CardContent, CardFooter, CardHeader, CardTitle } from '@tool-school/ui';
import { ArrowRight, CheckCircle2, ExternalLink, GitBranch, Sparkles } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { apiPublicServerFetch } from '@/lib/api-server';
import { formatCourseLevel, formatDate } from '@/lib/format';
import type { CourseLevel } from '@tool-school/shared';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Proof-of-Work Lab Showcase',
  description:
    'Creator-verified hands-on engineering projects built and shipped by Tool School learners.'
};

interface ShowcaseItem {
  id: string;
  labTitle: string;
  labSummary: string;
  courseSlug: string;
  courseTitle: string;
  courseCategory: string;
  courseLevel: CourseLevel;
  builderName: string;
  repoUrl: string;
  liveUrl: string | null;
  reviewedAt: string | null;
}

export default async function LabShowcasePage() {
  const payload = await apiPublicServerFetch<{ items: ShowcaseItem[] }>(
    '/api/labs/showcase?limit=24',
    { revalidate: 120 }
  ).catch(() => null);

  const items = payload?.items ?? [];

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-12 sm:px-6">
      <div className="flex flex-col justify-between gap-4 border-b border-zinc-200 pb-6 sm:flex-row sm:items-end dark:border-zinc-800">
        <div className="max-w-2xl space-y-2">
          <Badge variant="success">
            <CheckCircle2 className="h-3 w-3" />
            Creator-Verified Proof of Work
          </Badge>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Student Lab Showcase
          </h1>
          <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            Every project featured here passed human code review on a Tool School hands-on lab
            and was explicitly opted in by its builder.
          </p>
        </div>
        <Button asChild>
          <Link href="/courses">
            Build Your Own Lab
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>

      {items.length === 0 ? (
        <Card className="p-10 text-center">
          <Sparkles className="mx-auto h-6 w-6 text-indigo-500" />
          <p className="mt-3 text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Be the first engineer featured in the showcase
          </p>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Complete the free starter lab, opt in to the public gallery on submission, and pass
            creator review to display your shipped project here.
          </p>
          <Button className="mt-5" asChild>
            <Link href="/courses/production-api-starter-kit-free-bootcamp">
              Start Free Starter Lab
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <Card key={item.id} className="flex flex-col justify-between">
              <CardHeader className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="neutral">{item.courseCategory}</Badge>
                  <Badge variant="accent">{formatCourseLevel(item.courseLevel)}</Badge>
                </div>
                <CardTitle className="text-base">{item.labTitle}</CardTitle>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Built by{' '}
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {item.builderName}
                  </span>
                  {item.reviewedAt ? ` · Verified ${formatDate(item.reviewedAt)}` : ''}
                </p>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="line-clamp-3 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  {item.labSummary}
                </p>
                <Link
                  href={`/courses/${item.courseSlug}`}
                  className="inline-block text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Playbook: {item.courseTitle}
                </Link>
              </CardContent>
              <CardFooter className="flex flex-wrap gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                <Button size="sm" variant="outline" asChild>
                  <a href={item.repoUrl} target="_blank" rel="noopener noreferrer">
                    <GitBranch className="h-3.5 w-3.5" />
                    Repository
                  </a>
                </Button>
                {item.liveUrl && (
                  <Button size="sm" variant="ghost" asChild>
                    <a href={item.liveUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-3.5 w-3.5" />
                      Live Demo
                    </a>
                  </Button>
                )}
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
