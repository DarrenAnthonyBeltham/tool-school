'use client';

import { useEffect, useState } from 'react';
import { AuthForm } from '@/components/auth-form';

const POST_LOGIN_NEXT_KEY = 'tool_school_post_login_next';

function sanitizeNextPath(raw: string | null): string | undefined {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) {
    return undefined;
  }
  return raw;
}

export default function LoginPage() {
  const [nextPath, setNextPath] = useState<string | undefined>(undefined);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = sanitizeNextPath(params.get('next'));

    if (fromQuery) {
      sessionStorage.setItem(POST_LOGIN_NEXT_KEY, fromQuery);
      setNextPath(fromQuery);
      window.history.replaceState(null, '', '/login');
      return;
    }

    const fromStorage = sanitizeNextPath(
      sessionStorage.getItem(POST_LOGIN_NEXT_KEY)
    );
    if (fromStorage) {
      setNextPath(fromStorage);
    }
  }, []);

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] items-center justify-center bg-[#f8f6f1] px-4 py-12 dark:bg-[#151618]">
      <div className="animate-hero-enter w-full max-w-md">
        <AuthForm mode="login" nextPath={nextPath} />
      </div>
    </div>
  );
}