'use client';

import { canAccessStudio, type SessionUser } from '@tool-school/shared';
import { Badge, Button } from '@tool-school/ui';
import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getInitials } from '@/lib/course-visuals';

export function MobileNavMenu({ user }: { user: SessionUser | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const links: Array<{ href: string; label: string }> = [
    { href: '/courses', label: 'Courses' },
    { href: '/showcase', label: 'Showcase' },
    { href: '/pricing', label: 'Pricing' }
  ];

  if (user) {
    links.push({ href: '/learn', label: 'My Learning' });
    links.push({ href: '/billing', label: 'Billing' });
    links.push({ href: '/account', label: 'Account & Profile' });
    links.push({
      href: '/studio',
      label: canAccessStudio(user) ? 'Creator Studio' : 'Become a Creator'
    });
    if (user.role === 'ADMIN') {
      links.push({ href: '/admin/moderation', label: 'Admin Moderation' });
    }
  }

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-zinc-200/90 bg-white text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
      >
        {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
      </button>

      {open && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="fixed inset-0 top-15 z-40 bg-black/40 backdrop-blur-xs"
          />
          <div className="select-content-animated fixed inset-x-0 top-15 z-50 max-h-[calc(100vh-3.75rem)] overflow-y-auto border-b border-zinc-200 bg-white/95 px-4 py-4 shadow-xl backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/95">
            {user && (
              <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-3 dark:border-zinc-800 dark:bg-zinc-900/80">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 font-mono text-xs font-semibold text-white">
                    {getInitials(user.name)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {user.name}
                    </p>
                    <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                      {user.email}
                    </p>
                  </div>
                </div>
                <Badge variant={user.planTier === 'FREE' ? 'neutral' : 'accent'}>
                  AI {user.planTier}
                </Badge>
              </div>
            )}

            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {links.map((item) => {
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setOpen(false)}
                    className={`rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                        : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            {!user && (
              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-zinc-200/80 pt-4 sm:hidden dark:border-zinc-800">
                <Button variant="outline" size="md" asChild>
                  <Link href="/login" onClick={() => setOpen(false)}>
                    Sign in
                  </Link>
                </Button>
                <Button size="md" asChild>
                  <Link href="/register" onClick={() => setOpen(false)}>
                    Get started
                  </Link>
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
