import { Terminal } from 'lucide-react';
import Link from 'next/link';
import { getServerSession } from '@/lib/api-server';
import { MobileNavMenu } from './mobile-nav-menu';
import { ThemeToggle } from './theme-toggle';
import { UserNav } from './user-nav';

export async function SiteHeader() {
  const user = await getServerSession();

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/90 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/90">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-600 text-white">
              <Terminal className="h-4 w-4" />
            </span>
            <span>Tool School</span>
          </Link>
          <nav className="hidden items-center gap-4 text-sm text-zinc-600 md:flex dark:text-zinc-400">
            <Link
              href="/courses"
              className="transition-colors hover:text-zinc-900 dark:hover:text-zinc-50"
            >
              Courses
            </Link>
            <Link
              href="/showcase"
              className="transition-colors hover:text-zinc-900 dark:hover:text-zinc-50"
            >
              Showcase
            </Link>
            <Link
              href="/pricing"
              className="transition-colors hover:text-zinc-900 dark:hover:text-zinc-50"
            >
              Pricing
            </Link>
            {user && (
              <Link
                href="/learn"
                className="transition-colors hover:text-zinc-900 dark:hover:text-zinc-50"
              >
                My Learning
              </Link>
            )}
            {user?.role === 'ADMIN' && (
              <Link
                href="/admin/moderation"
                className="transition-colors hover:text-zinc-900 dark:hover:text-zinc-50"
              >
                Moderation
              </Link>
            )}
            {user && (
              <Link
                href="/billing"
                className="transition-colors hover:text-zinc-900 dark:hover:text-zinc-50"
              >
                Billing
              </Link>
            )}
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <UserNav user={user} />
          <MobileNavMenu user={user} />
        </div>
      </div>
    </header>
  );
}