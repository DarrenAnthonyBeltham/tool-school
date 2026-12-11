'use client';

import { canAccessStudio, type SessionUser } from '@tool-school/shared';
import { Badge, Button } from '@tool-school/ui';
import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { getPublicApiUrl } from '@/lib/api-client';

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
        <Button variant="ghost" size="sm" asChild>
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
          className="text-sm font-medium text-zinc-800 transition-colors hover:text-indigo-600 dark:text-zinc-200 dark:hover:text-indigo-400"
        >
          {user.name}
        </Link>
        {user.planTier !== 'FREE' && (
          <Link href="/billing">
            <Badge variant={user.planTier === 'MAX' ? 'success' : 'accent'}>
              AI {user.planTier}
            </Badge>
          </Link>
        )}
        <Badge variant="neutral">{user.role}</Badge>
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