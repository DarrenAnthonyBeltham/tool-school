'use client';

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from '@tool-school/ui';
import { Eye, EyeOff, Terminal } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { claimPendingReferralIfAny } from '@/lib/analytics';
import { getPublicApiUrl } from '@/lib/api-client';

const POST_LOGIN_NEXT_KEY = 'tool_school_post_login_next';

function sanitizeNextPath(raw?: string | null): string | undefined {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return undefined;
  }
  return raw;
}

interface AuthFormProps {
  mode: 'login' | 'register';
  nextPath?: string;
}

export function AuthForm({ mode, nextPath }: AuthFormProps) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  useEffect(() => {
    void fetch(`${getPublicApiUrl()}/api/auth-config`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { googleEnabled?: boolean } | null) => {
        if (data?.googleEnabled) {
          setGoogleEnabled(true);
        }
      })
      .catch(() => undefined);
  }, []);

  async function handleGoogleAuth() {
    setIsGoogleLoading(true);
    setErrorMessage(null);
    try {
      const target = sanitizeNextPath(nextPath) ?? '/learn';
      const callbackURL = `${window.location.origin}${target}`;
      const response = await fetch(`${getPublicApiUrl()}/api/auth/sign-in/social`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          provider: 'google',
          callbackURL
        })
      });
      if (!response.ok) {
        setErrorMessage('Unable to start Google sign-in right now.');
        return;
      }
      const data = (await response.json()) as { url?: string };
      if (data.url) {
        window.location.href = data.url;
      }
    } catch {
      setErrorMessage('Unable to reach authentication server.');
    } finally {
      setIsGoogleLoading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);

    const endpoint =
      mode === 'login' ? '/api/auth/sign-in/email' : '/api/auth/sign-up/email';
    const payload =
      mode === 'login' ? { email, password } : { name, email, password };

    try {
      const response = await fetch(`${getPublicApiUrl()}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string };
        setErrorMessage(body.message ?? 'Authentication failed. Check your credentials.');
        return;
      }

      await claimPendingReferralIfAny();

      const storedNext =
        typeof window !== 'undefined'
          ? sessionStorage.getItem(POST_LOGIN_NEXT_KEY)
          : null;
      const target =
        sanitizeNextPath(nextPath) ?? sanitizeNextPath(storedNext) ?? '/learn';

      if (typeof window !== 'undefined') {
        sessionStorage.removeItem(POST_LOGIN_NEXT_KEY);
      }

      router.push(target);
      router.refresh();
    } catch {
      setErrorMessage('Unable to reach authentication server.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card className="mx-auto w-full max-w-md overflow-hidden shadow-lg shadow-indigo-950/5 dark:shadow-indigo-950/30">
      <div
        aria-hidden="true"
        className="h-1.5 w-full bg-gradient-to-r from-indigo-600 via-violet-500 to-emerald-500"
      />
      <CardHeader className="space-y-2 pb-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xs">
          <Terminal className="h-4 w-4" />
        </div>
        <CardTitle className="text-xl font-bold">
          {mode === 'login' ? 'Sign in to Tool School' : 'Create your account'}
        </CardTitle>
        <CardDescription>
          {mode === 'login'
            ? 'Access your enrolled playbooks, progress tracking, and cited AI Tutor.'
            : 'Start shipping real engineering labs and verifiable credentials.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4">
          {mode === 'register' && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="name" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Full name
              </label>
              <Input
                id="name"
                required
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Raka Wijaya"
              />
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="email" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Email address
            </label>
            <Input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="student@toolschool.dev"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="password" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Password
              </label>
              {mode === 'login' && (
                <Link
                  href="/forgot-password"
                  className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Forgot password?
                </Link>
              )}
            </div>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Minimum 8 characters"
                className="pr-9"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {errorMessage && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {errorMessage}
            </p>
          )}

          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign in'
                : 'Create account'}
          </Button>
        </form>

        {googleEnabled && (
          <div className="mt-4">
            <div className="relative mb-4 flex items-center justify-center">
              <div className="w-full border-t border-zinc-200 dark:border-zinc-800" />
              <span className="bg-white px-2 text-[11px] uppercase tracking-wider text-zinc-400 dark:bg-zinc-950">
                or
              </span>
              <div className="w-full border-t border-zinc-200 dark:border-zinc-800" />
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={isGoogleLoading}
              onClick={() => void handleGoogleAuth()}
              className="w-full"
            >
              {isGoogleLoading ? 'Redirecting to Google...' : 'Continue with Google'}
            </Button>
          </div>
        )}

        <p className="mt-5 text-center text-xs text-zinc-500 dark:text-zinc-400">
          {mode === 'login' ? (
            <>
              New to Tool School?{' '}
              <Link
                href={nextPath ? `/register?next=${encodeURIComponent(nextPath)}` : '/register'}
                className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Create an account
              </Link>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <Link
                href={nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : '/login'}
                className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Sign in
              </Link>
            </>
          )}
        </p>
      </CardContent>
    </Card>
  );
}