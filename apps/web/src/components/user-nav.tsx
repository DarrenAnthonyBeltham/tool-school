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
      sessionStorage.removeItem('tool_school_post_login_next');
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
      <div className="flex items-center gap-3">
        <Link
          href="/login"
          className="hidden text-sm font-medium text-[#57534e] transition-colors hover:text-[#1a1917] sm:inline-block dark:text-[#a4a096] dark:hover:text-[#eceae4]"
        >
          Sign in
        </Link>
        <Button size="sm" asChild>
          <Link href="/register">Get started</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="hidden items-center gap-2 sm:flex">
      {canAccessStudio(user) && (
        <Button variant="outline" size="sm" asChild>
          <Link href="/studio">Studio</Link>
        </Button>
      )}
      <div className="flex items-center gap-2">
        <Link
          href="/account"
          className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm text-[#57534e] transition-colors hover:bg-[#efeae0] hover:text-[#1a1917] dark:text-[#a4a096] dark:hover:bg-[#24262b] dark:hover:text-[#eceae4]"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#efeae0] font-mono text-xs font-medium text-[#1a1917] dark:bg-[#24262b] dark:text-[#eceae4]">
            {getInitials(user.name)}
          </span>
          <span className="max-w-28 truncate font-medium text-[#1a1917] dark:text-[#eceae4]">
            {user.name}
          </span>
        </Link>
        {user.planTier !== 'FREE' && (
          <Badge variant="accent">{user.planTier === 'MAX' ? 'Max' : 'Pro'}</Badge>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Sign out"
        disabled={isSigningOut}
        onClick={() => void handleSignOut()}
      >
        <LogOut className="h-4 w-4" strokeWidth={1.5} />
      </Button>
    </div>
  );
}
