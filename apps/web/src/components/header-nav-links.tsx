'use client';

import type { SessionUser } from '@tool-school/shared';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function HeaderNavLinks({ user }: { user: SessionUser | null }) {
  const pathname = usePathname();

  const items: Array<{ href: string; label: string }> = [
    { href: '/courses', label: 'Courses' },
    { href: '/showcase', label: 'Showcase' },
    { href: '/pricing', label: 'Pricing' }
  ];

  if (user) {
    items.push({ href: '/learn', label: 'My Learning' });
    items.push({ href: '/billing', label: 'Billing' });
    if (user.role === 'STUDENT') {
      items.push({ href: '/studio', label: 'Teach' });
    }
    if (user.role === 'ADMIN') {
      items.push({ href: '/admin/moderation', label: 'Moderation' });
    }
  }

  return (
    <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
      {items.map((item) => {
        const isActive =
          pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? 'page' : undefined}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              isActive
                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
