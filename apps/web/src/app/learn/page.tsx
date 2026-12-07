import { Badge, Button, Card } from '@tool-school/ui';
import { ArrowRight, BookOpen } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { apiAuthServerFetch, getServerSession } from '@/lib/api-server';
import type { BillingOverviewResponse } from '@/lib/api-types';
import { formatCourseLevel } from '@/lib/format';

export default async function MyLearningPage() {
  const user = await getServerSession();
  if (!user) {
    redirect('/courses');
  }

  const overview = await apiAuthServerFetch<BillingOverviewResponse>(
    '/api/billing/overview'
  );
  const ownedCourses = overview?.ownedCourses ?? [];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            My Learning
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Pick up where you left off across your enrolled playbooks.
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href="/courses">Browse Catalog</Link>
        </Button>
      </div>

      {ownedCourses.length === 0 ? (
        <Card className="p-10 text-center">
          <p className="text-base font-medium text-zinc-900 dark:text-zinc-100">
            No enrolled courses yet
          </p>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Explore the catalog to read free preview chapters or unlock a full playbook.
          </p>
          <Button className="mt-5" asChild>
            <Link href="/courses">Explore Courses</Link>
          </Button>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ownedCourses.map((course) => (
            <Card key={course.enrollmentId} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center gap-2">
                  <Badge variant="neutral">{course.category}</Badge>
                  <Badge variant="accent">{formatCourseLevel(course.level)}</Badge>
                </div>
                <h2 className="mt-3 text-base font-semibold text-zinc-900 dark:text-zinc-50">
                  {course.courseTitle}
                </h2>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-zinc-100 pt-3 dark:border-zinc-800">
                <span className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                  <BookOpen className="h-3.5 w-3.5" />
                  Enrolled
                </span>
                <Button size="sm" asChild>
                  <Link href={`/learn/${course.courseSlug}`}>
                    Continue
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}