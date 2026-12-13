'use client';

import { canAccessStudio, type SessionUser } from '@tool-school/shared';
import { Badge, Button } from '@tool-school/ui';
import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { getPublicApiUrl } from '@/lib/api-client';
import { getInitials } from '@/lib/course-visuals';

export function UserNav({ user }: { user: SessionUser | null }) {
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);

  async function handleSignOut() {
    setIsSigningOut(true);
    try {
      await fetch(`${getPublicApiUrl()}/api/auth/sign-out`, {
        method: 'POST',
        credentials: 'include'
      });
      router.push('/');
      router.refresh();
    } finally {
      setIsSigningOut(false);
    }
  }

  if (!user) {
    return (
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild className="hidden sm:inline-flex">
          <Link href="/login">Sign in</Link>
        </Button>
        <Button size="sm" asChild>
          <Link href="/register">Get started</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5">
      {canAccessStudio(user) && (
        <Button variant="outline" size="sm" asChild>
          <Link href="/studio">Studio</Link>
        </Button>
      )}
      <div className="hidden items-center gap-2 sm:flex">
        <Link
          href="/account"
          className="inline-flex items-center gap-2 rounded-full border border-zinc-200/80 bg-zinc-50/80 py-1 pl-1 pr-3 text-xs font-medium text-zinc-800 transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-indigo-500/40 dark:hover:text-indigo-300"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 font-mono text-[10px] font-semibold text-white">
            {getInitials(user.name)}
          </span>
          <span className="max-w-28 truncate">{user.name}</span>
        </Link>
        {user.planTier !== 'FREE' && (
          <Link href="/billing">
            <Badge variant={user.planTier === 'MAX' ? 'success' : 'accent'}>
              AI {user.planTier}
            </Badge>
          </Link>
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Sign out"
        disabled={isSigningOut}
        onClick={() => void handleSignOut()}
      >
        <LogOut className="h-4 w-4" />
      </Button>
    </div>
  );
}