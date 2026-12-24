import { Terminal } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { getServerSession } from '@/lib/api-server';
import { HeaderNavLinks } from './header-nav-links';
import { MobileNavMenu } from './mobile-nav-menu';
import { ThemeToggle } from './theme-toggle';
import { UserNav } from './user-nav';

async function HeaderSessionDesktopNav() {
  const user = await getServerSession();
  return <HeaderNavLinks user={user} />;
}

async function HeaderSessionActions() {
  const user = await getServerSession();
  return (
    <>
      <UserNav user={user} />
      <MobileNavMenu user={user} />
    </>
  );
}

function DesktopNavFallback() {
  return <HeaderNavLinks user={null} />;
}

function ActionsFallback() {
  return (
    <div className="flex items-center gap-2" aria-hidden="true">
      <div className="hidden h-9 w-16 rounded-lg bg-zinc-100 sm:block dark:bg-zinc-900" />
      <div className="h-9 w-24 rounded-lg bg-zinc-100 dark:bg-zinc-900" />
      <div className="h-9 w-9 rounded-lg bg-zinc-100 lg:hidden dark:bg-zinc-900" />
    </div>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/80 backdrop-blur-lg supports-[backdrop-filter]:bg-white/75 dark:border-zinc-800/80 dark:bg-zinc-950/80 dark:supports-[backdrop-filter]:bg-zinc-950/75">
      <div className="mx-auto flex h-15 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="group flex items-center gap-2.5 text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xs shadow-indigo-600/25 transition-transform duration-150 group-hover:scale-105">
              <Terminal className="h-4 w-4" />
            </span>
            <span className="text-[15px] font-bold tracking-tight">Tool School</span>
          </Link>
          <Suspense fallback={<DesktopNavFallback />}>
            <HeaderSessionDesktopNav />
          </Suspense>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Suspense fallback={<ActionsFallback />}>
            <HeaderSessionActions />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
