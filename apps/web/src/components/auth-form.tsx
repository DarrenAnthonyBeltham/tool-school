'use client';

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from '@tool-school/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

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

      const storedNext =
        typeof window !== 'undefined'
          ? sessionStorage.getItem(POST_LOGIN_NEXT_KEY)
          : null;
      const target =
        sanitizeNextPath(nextPath) ?? sanitizeNextPath(storedNext) ?? '/courses';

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
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <CardTitle>{mode === 'login' ? 'Sign in to Tool School' : 'Create your account'}</CardTitle>
        <CardDescription>
          {mode === 'login'
            ? 'Access your enrolled playbooks, progress tracking, and AI Tutor.'
            : 'Start learning with structured engineering playbooks.'}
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
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="student@toolschool.dev"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="password" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Password
            </label>
            <Input
              id="password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Minimum 8 characters"
            />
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

        <p className="mt-5 text-center text-xs text-zinc-500 dark:text-zinc-400">
          {mode === 'login' ? (
            <>
              New to Tool School?{' '}
              <Link href="/register" className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                Create an account
              </Link>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <Link href="/login" className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                Sign in
              </Link>
            </>
          )}
        </p>
      </CardContent>
    </Card>
  );
}