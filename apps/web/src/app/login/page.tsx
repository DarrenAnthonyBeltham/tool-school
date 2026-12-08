'use client';

import { useEffect, useState } from 'react';
import { AuthForm } from '@/components/auth-form';

const POST_LOGIN_NEXT_KEY = 'tool_school_post_login_next';

function sanitizeNextPath(raw: string | null): string | undefined {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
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
    <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-7xl items-center justify-center px-4 py-12">
      <AuthForm mode="login" nextPath={nextPath} />
    </div>
  );
}