'use client';

import { canAccessStudio, type SessionUser } from '@tool-school/shared';
import { Badge, Button } from '@tool-school/ui';
import { LogOut, Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { getPublicApiUrl } from '@/lib/api-client';
import { getInitials } from '@/lib/course-visuals';

export function MobileNavMenu({ user }: { user: SessionUser | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const panel = panelRef.current;
    if (panel) {
      const firstFocusable = panel.querySelector<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      (firstFocusable ?? panel).focus();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) {
        return;
      }
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) {
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        return;
      }
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !panelRef.current.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      const restoreTarget =
        previouslyFocused && document.contains(previouslyFocused)
          ? previouslyFocused
          : toggleRef.current;
      if (restoreTarget && document.contains(restoreTarget)) {
        restoreTarget.focus();
      }
    };
  }, [open]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      sessionStorage.removeItem('tool_school_post_login_next');
      await fetch(`${getPublicApiUrl()}/api/auth/sign-out`, {
        method: 'POST',
        credentials: 'include'
      });
      setOpen(false);
      router.push('/');
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const links: Array<{ href: string; label: string }> = [
    { href: '/courses', label: 'Playbooks' },
    { href: '/showcase', label: 'Showcase' },
    { href: '/pricing', label: 'Pricing' }
  ];

  if (user) {
    links.push({ href: '/learn', label: 'My learning' });
    links.push({ href: '/billing', label: 'Billing' });
    links.push({ href: '/account', label: 'Account and profile' });
    links.push({
      href: '/studio',
      label: canAccessStudio(user) ? 'Creator studio' : 'Become a creator'
    });
    if (user.role === 'ADMIN') {
      links.push({ href: '/admin/moderation', label: 'Admin moderation' });
    }
  }

  return (
    <div className="lg:hidden">
      <button
        ref={toggleRef}
        type="button"
        aria-label={open ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={open}
        aria-controls="mobile-navigation-panel"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-black/12 bg-[#fdfcf9] text-[#1a1917] transition-colors hover:bg-[#efeae0] dark:border-white/12 dark:bg-[#1b1d20] dark:text-[#eceae4] dark:hover:bg-[#24262b]"
      >
        {open ? (
          <X className="h-4 w-4" strokeWidth={1.5} />
        ) : (
          <Menu className="h-4 w-4" strokeWidth={1.5} />
        )}
      </button>

      {open && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="fixed inset-0 top-14 z-40 bg-[#101113]/45 backdrop-blur-xs"
          />
          <div
            ref={panelRef}
            id="mobile-navigation-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation menu"
            tabIndex={-1}
            className="select-content-animated motion-reduce:animate-none fixed inset-x-0 top-14 z-50 max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-b border-black/10 bg-[#fdfcf9] px-4 py-4 shadow-[0_8px_24px_rgba(26,25,23,0.10)] dark:border-white/10 dark:bg-[#1b1d20]"
          >
            {user && (
              <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-black/10 bg-[#f2efe9] p-3 dark:border-white/10 dark:bg-[#151618]">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1a1917] font-mono text-xs font-medium text-[#f8f6f1] dark:bg-[#eceae4] dark:text-[#151618]">
                    {getInitials(user.name)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#1a1917] dark:text-[#eceae4]">
                      {user.name}
                    </p>
                    <p className="truncate text-xs text-[#6f6a63] dark:text-[#848078]">
                      {user.email}
                    </p>
                  </div>
                </div>
                {user.planTier !== 'FREE' && (
                  <Badge variant="accent">{user.planTier === 'MAX' ? 'Max' : 'Pro'}</Badge>
                )}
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
                    className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#efeae0] text-[#1a1917] dark:bg-[#24262b] dark:text-[#eceae4]'
                        : 'text-[#57534e] hover:bg-[#f2efe9] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:bg-[#24262b]/70 dark:hover:text-[#eceae4]'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            {user ? (
              <div className="mt-4 border-t border-black/10 pt-3 sm:hidden dark:border-white/10">
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  className="w-full"
                  disabled={signingOut}
                  onClick={() => void handleSignOut()}
                >
                  <LogOut className="h-4 w-4" strokeWidth={1.5} />
                  {signingOut ? 'Signing out' : 'Sign out'}
                </Button>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-black/10 pt-4 sm:hidden dark:border-white/10">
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
