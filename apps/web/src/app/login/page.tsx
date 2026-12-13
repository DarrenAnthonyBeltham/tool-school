'use client';

import { useEffect, useState } from 'react';
import { AuthForm } from '@/components/auth-form';
import { AmbientAurora } from '@/components/motion-primitives';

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
    <div className="relative flex min-h-[calc(100vh-3.75rem)] items-center justify-center overflow-hidden bg-hero-atmosphere px-4 py-12">
      <AmbientAurora variant="hero" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-grid-subtle [mask-image:radial-gradient(ellipse_at_center,white,transparent_75%)]"
      />
      <div className="animate-hero-enter relative w-full max-w-md">
        <AuthForm mode="login" nextPath={nextPath} />
      </div>
    </div>
  );
}