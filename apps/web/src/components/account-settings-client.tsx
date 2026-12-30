'use client';

import type { SessionUser } from '@tool-school/shared';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from '@tool-school/ui';
import { ExternalLink, KeyRound, Laptop, LogOut, UserCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiClientFetch, ClientApiError, getPublicApiUrl } from '@/lib/api-client';
import { CreatorActivationCard } from './creator-activation-card';

export function AccountSettingsClient({ user }: { user: SessionUser }) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [sessions, setSessions] = useState<
    Array<{
      id: string;
      ipAddress: string | null;
      userAgent: string | null;
      createdAt: string;
      expiresAt: string;
      isCurrent: boolean;
    }>
  >([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const res = await apiClientFetch<{
        items: Array<{
          id: string;
          ipAddress: string | null;
          userAgent: string | null;
          createdAt: string;
          expiresAt: string;
          isCurrent: boolean;
        }>;
      }>('/api/me/sessions');
      setSessions(res.items ?? []);
    } catch {
      void 0;
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  async function handleRevokeSession(sessionId: string) {
    setRevokingId(sessionId);
    setSessionMessage(null);
    try {
      await apiClientFetch(`/api/me/sessions/${sessionId}`, { method: 'DELETE' });
      setSessions((prev) => prev.filter((item) => item.id !== sessionId));
      setSessionMessage('Session revoked.');
    } catch {
      setSessionMessage('Unable to revoke session.');
    } finally {
      setRevokingId(null);
    }
  }

  async function handleRevokeOtherSessions() {
    setRevokingId('all');
    setSessionMessage(null);
    try {
      const res = await apiClientFetch<{ revokedCount: number }>(
        '/api/me/sessions/revoke-others',
        { method: 'POST' }
      );
      setSessions((prev) => prev.filter((item) => item.isCurrent));
      setSessionMessage(`Signed out ${res.revokedCount} other session(s).`);
    } catch {
      setSessionMessage('Unable to revoke other sessions.');
    } finally {
      setRevokingId(null);
    }
  }

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileSaving(true);
    setProfileMessage(null);
    setProfileError(null);
    try {
      await apiClientFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim() })
      });
      setProfileMessage('Display name updated. Future certificates and showcase cards will use this name.');
      router.refresh();
    } catch (error) {
      setProfileError(
        error instanceof ClientApiError ? error.message : 'Unable to update profile.'
      );
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordMessage(null);
    setPasswordError(null);

    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setPasswordSaving(true);
    try {
      const response = await fetch(`${getPublicApiUrl()}/api/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          currentPassword,
          newPassword,
          revokeOtherSessions: true
        })
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { message?: string };
        setPasswordError(body.message ?? 'Current password is incorrect or update failed.');
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage(
        'Password changed successfully. Other active sessions have been signed out.'
      );
      await loadSessions();
    } catch {
      setPasswordError('Unable to reach authentication server.');
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Account &amp; Profile
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Manage your certificate display name, login security, and public proof-of-work portfolio.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="neutral">{user.role}</Badge>
          <Badge variant={user.planTier === 'FREE' ? 'neutral' : 'accent'}>
            AI {user.planTier}
          </Badge>
          <Button size="sm" variant="outline" asChild>
            <Link href={`/u/${user.id}`}>
              Public Portfolio
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Profile Details
          </CardTitle>
          <CardDescription>
            Your full name appears on verified Tool School completion certificates and opted-in lab showcase cards.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void handleSaveProfile(event)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="account-email" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Email address
              </label>
              <Input id="account-email" value={user.email} disabled />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="account-name" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Display / Certificate Name
              </label>
              <Input
                id="account-name"
                required
                minLength={2}
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>

            {profileMessage && (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                {profileMessage}
              </p>
            )}
            {profileError && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {profileError}
              </p>
            )}

            <Button type="submit" disabled={profileSaving}>
              {profileSaving ? 'Saving...' : 'Save Display Name'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Change Password
          </CardTitle>
          <CardDescription>
            Update your account password (minimum 8 characters).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void handleChangePassword(event)} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="current-pw" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Current password
              </label>
              <Input
                id="current-pw"
                type="password"
                required
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="new-pw" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  New password
                </label>
                <Input
                  id="new-pw"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="confirm-pw" className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Confirm new password
                </label>
                <Input
                  id="confirm-pw"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                />
              </div>
            </div>

            {passwordMessage && (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                {passwordMessage}
              </p>
            )}
            {passwordError && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {passwordError}
              </p>
            )}

            <Button type="submit" disabled={passwordSaving}>
              {passwordSaving ? 'Updating...' : 'Change Password'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Laptop className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                Active Sessions &amp; Devices
              </CardTitle>
              <CardDescription className="mt-1">
                Review active sign-ins and revoke unrecognized devices immediately.
              </CardDescription>
            </div>
            {sessions.some((s) => !s.isCurrent) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={revokingId === 'all'}
                onClick={() => void handleRevokeOtherSessions()}
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out other devices
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {sessionMessage && (
            <p className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
              {sessionMessage}
            </p>
          )}
          {sessionsLoading ? (
            <p className="text-xs text-zinc-500">Loading active sessions...</p>
          ) : sessions.length === 0 ? (
            <p className="text-xs text-zinc-500">No active sessions found.</p>
          ) : (
            <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
              {sessions.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="max-w-xs truncate font-medium text-zinc-900 dark:text-zinc-100">
                        {item.userAgent || 'Browser session'}
                      </span>
                      {item.isCurrent && <Badge variant="success">Current</Badge>}
                    </div>
                    <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      IP: {item.ipAddress || 'Unknown'} · Started{' '}
                      {new Date(item.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  {!item.isCurrent && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={revokingId === item.id}
                      onClick={() => void handleRevokeSession(item.id)}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {user.role === 'STUDENT' && <CreatorActivationCard redirectToStudio />}
    </div>
  );
}
