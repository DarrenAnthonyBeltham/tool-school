'use client';

import type { SessionUser } from '@tool-school/shared';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function HeaderNavLinks({ user }: { user: SessionUser | null }) {
  const pathname = usePathname();

  const items: Array<{ href: string; label: string }> = [
    { href: '/courses', label: 'Playbooks' },
    { href: '/showcase', label: 'Showcase' },
    { href: '/pricing', label: 'Pricing' }
  ];

  if (user) {
    items.push({ href: '/learn', label: 'My learning' });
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
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
              isActive
                ? 'bg-[#efeae0] text-[#1a1917] dark:bg-[#24262b] dark:text-[#eceae4] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                : 'text-[#57534e] hover:bg-[#efeae0]/60 hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:bg-[#24262b]/60 dark:hover:text-[#eceae4]'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
