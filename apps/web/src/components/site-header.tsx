import { Terminal } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { getServerSession } from '@/lib/api-server';
import { CommandPaletteTrigger } from './command-palette';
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
      <div className="hidden h-8 w-14 rounded-lg bg-[#efeae0] sm:block dark:bg-[#24262b]" />
      <div className="h-8 w-24 rounded-lg bg-[#efeae0] dark:bg-[#24262b]" />
      <div className="h-9 w-9 rounded-lg bg-[#efeae0] lg:hidden dark:bg-[#24262b]" />
    </div>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-black/10 bg-[#f8f6f1]/90 backdrop-blur-md dark:border-white/10 dark:bg-[#151618]/90">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-[#1a1917] dark:text-[#eceae4]"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#1a1917] text-[#f8f6f1] dark:bg-[#eceae4] dark:text-[#151618]">
              <Terminal className="h-4 w-4" strokeWidth={1.5} />
            </span>
            <span className="text-base font-medium tracking-[-0.01em]">Tool School</span>
          </Link>
          <Suspense fallback={<DesktopNavFallback />}>
            <HeaderSessionDesktopNav />
          </Suspense>
        </div>
        <div className="flex items-center gap-2">
          <CommandPaletteTrigger />
          <ThemeToggle />
          <Suspense fallback={<ActionsFallback />}>
            <HeaderSessionActions />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
