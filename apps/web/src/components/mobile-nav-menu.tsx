'use client';

import { canAccessStudio, type SessionUser } from '@tool-school/shared';
import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

export function MobileNavMenu({ user }: { user: SessionUser | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const links: Array<{ href: string; label: string }> = [
    { href: '/courses', label: 'Courses' },
    { href: '/showcase', label: 'Showcase' },
    { href: '/pricing', label: 'Pricing' }
  ];

  if (user) {
    links.push({ href: '/learn', label: 'My Learning' });
    links.push({ href: '/billing', label: 'Billing' });
    links.push({ href: '/account', label: 'Account & Profile' });
    if (canAccessStudio(user)) {
      links.push({ href: '/studio', label: 'Creator Studio' });
    }
    if (user.role === 'ADMIN') {
      links.push({ href: '/admin/moderation', label: 'Admin Moderation' });
    }
  }

  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-900"
      >
        {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
      </button>

      {open && (
        <div className="fixed inset-x-0 top-14 z-50 border-b border-zinc-200 bg-white px-4 py-4 shadow-lg dark:border-zinc-800 dark:bg-zinc-950">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {links.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={`rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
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
        </div>
      )}
    </div>
  );
}
