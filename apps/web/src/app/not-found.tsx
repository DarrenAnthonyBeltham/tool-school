import { Button } from '@tool-school/ui';
import { ArrowLeft, Compass, Terminal } from 'lucide-react';
import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-[65vh] max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
        <Terminal className="h-6 w-6" />
      </div>
      <p className="mt-4 font-mono text-xs font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
        404 · Page Not Found
      </p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
        We couldn&apos;t find that playbook or page
      </h1>
      <p className="mt-2 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
        The link may have moved, been archived, or set to private by its owner.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Button asChild>
          <Link href="/courses">
            <Compass className="h-4 w-4" />
            Browse Courses
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/">
            <ArrowLeft className="h-4 w-4" />
            Back Home
          </Link>
        </Button>
      </div>
    </div>
  );
}
