'use client';

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Switch
} from '@tool-school/ui';
import { AlertTriangle, Bell, Loader2, Mail, MessageSquare, Send } from 'lucide-react';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import type { NotificationPreferencesResponse } from '@/lib/api-types';

export function NotificationPreferencesCard() {
  const phoneInputId = useId();
  const phoneHintId = useId();

  const [data, setData] = useState<NotificationPreferencesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [whatsappEnabled, setWhatsappEnabled] = useState(false);
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [enrollmentAlerts, setEnrollmentAlerts] = useState(true);
  const [progressNudges, setProgressNudges] = useState(true);
  const [certificateAlerts, setCertificateAlerts] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingChannel, setTestingChannel] = useState<'EMAIL' | 'WHATSAPP' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadPreferences = useCallback(async () => {
    try {
      const response = await apiClientFetch<NotificationPreferencesResponse>(
        '/api/notifications/preferences'
      );
      setData(response);
      setEmailEnabled(response.preferences.emailEnabled);
      setWhatsappEnabled(response.preferences.whatsappEnabled);
      setWhatsappPhone(response.preferences.whatsappPhone ?? '');
      setEnrollmentAlerts(response.preferences.enrollmentAlerts);
      setProgressNudges(response.preferences.progressNudges);
      setCertificateAlerts(response.preferences.certificateAlerts);
    } catch {
      setErrorMessage('Unable to load notification preferences.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPreferences();
  }, [loadPreferences]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const updated = await apiClientFetch<NotificationPreferencesResponse>(
        '/api/notifications/preferences',
        {
          method: 'PUT',
          body: JSON.stringify({
            emailEnabled,
            whatsappEnabled,
            whatsappPhone: whatsappPhone.trim(),
            enrollmentAlerts,
            progressNudges,
            certificateAlerts
          })
        }
      );
      setData((prev) => ({
        preferences: updated.preferences,
        providers: updated.providers,
        recentLogs: prev?.recentLogs ?? []
      }));
      setWhatsappPhone(updated.preferences.whatsappPhone ?? '');
      setStatusMessage('Email and WhatsApp alert preferences saved.');
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError
          ? error.message
          : 'Unable to save notification preferences.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSendTest(channel: 'EMAIL' | 'WHATSAPP') {
    setTestingChannel(channel);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const response = await apiClientFetch<{
        deliveries: Array<{ channel: string; provider: string; status: string }>;
        recentLogs: NotificationPreferencesResponse['recentLogs'];
      }>('/api/notifications/test', {
        method: 'POST',
        body: JSON.stringify({ channel })
      });

      setData((prev) =>
        prev
          ? {
              ...prev,
              recentLogs: response.recentLogs
            }
          : prev
      );

      const first = response.deliveries[0];
      setStatusMessage(
        first
          ? `Test ${channel === 'WHATSAPP' ? 'WhatsApp' : 'Email'} processed via ${first.provider} (${first.status}).`
          : 'Test alert processed.'
      );
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError
          ? error.message
          : 'Unable to send test notification.'
      );
    } finally {
      setTestingChannel(null);
    }
  }

  return (
    <Card id="notifications">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Bell className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Lifecycle Email &amp; WhatsApp Alerts
          </CardTitle>
          {data && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={data.providers.emailConfigured ? 'success' : 'warning'}>
                Email: {data.providers.emailProvider}
              </Badge>
              <Badge variant={data.providers.whatsappConfigured ? 'success' : 'warning'}>
                WhatsApp: {data.providers.whatsappProvider}
              </Badge>
            </div>
          )}
        </div>
        <CardDescription>
          Receive enrollment receipts, creator lab verification alerts, completion certificates, and weekly progress nudges via Email and WhatsApp.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {data && (!data.providers.emailConfigured || !data.providers.whatsappConfigured) && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <p>
              One or more delivery providers are running in <strong>LOG_ONLY</strong> mode (credentials not configured in server env). Alerts are recorded in the delivery log below rather than sent externally.
            </p>
          </div>
        )}
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            Loading alert preferences...
          </div>
        ) : (
          <>
            <form onSubmit={(event) => void handleSave(event)} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-xl border border-zinc-200 px-4 py-3 dark:border-zinc-800">
                  <div className="flex items-center gap-2.5">
                    <Mail className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    <div>
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        Email Alerts
                      </p>
                      <p className="text-xs text-zinc-500">Resend transactional delivery</p>
                    </div>
                  </div>
                  <Switch
                    checked={emailEnabled}
                    onCheckedChange={setEmailEnabled}
                    aria-label="Enable email lifecycle alerts"
                  />
                </div>

                <div className="flex items-center justify-between rounded-xl border border-zinc-200 px-4 py-3 dark:border-zinc-800">
                  <div className="flex items-center gap-2.5">
                    <MessageSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <div>
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        WhatsApp Alerts
                      </p>
                      <p className="text-xs text-zinc-500">Fonnte / WhatsApp Cloud API</p>
                    </div>
                  </div>
                  <Switch
                    checked={whatsappEnabled}
                    onCheckedChange={setWhatsappEnabled}
                    aria-label="Enable WhatsApp lifecycle alerts"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={phoneInputId}
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  WhatsApp Number
                </label>
                <p id={phoneHintId} className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Enter with country code or Indonesian mobile format (e.g. 081234567890 or 6281234567890).
                </p>
                <Input
                  id={phoneInputId}
                  name="whatsappPhone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  aria-describedby={phoneHintId}
                  value={whatsappPhone}
                  onChange={(event) => setWhatsappPhone(event.target.value)}
                  placeholder="6281234567890"
                  className="max-w-sm font-mono text-xs"
                />
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <div className="flex items-center justify-between rounded-lg bg-zinc-50 px-3 py-2.5 text-xs dark:bg-zinc-900">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    Enrollment Welcome
                  </span>
                  <Switch
                    checked={enrollmentAlerts}
                    onCheckedChange={setEnrollmentAlerts}
                    aria-label="Toggle enrollment welcome alerts"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg bg-zinc-50 px-3 py-2.5 text-xs dark:bg-zinc-900">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    Labs &amp; Progress
                  </span>
                  <Switch
                    checked={progressNudges}
                    onCheckedChange={setProgressNudges}
                    aria-label="Toggle lab and progress alerts"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg bg-zinc-50 px-3 py-2.5 text-xs dark:bg-zinc-900">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    Certificates
                  </span>
                  <Switch
                    checked={certificateAlerts}
                    onCheckedChange={setCertificateAlerts}
                    aria-label="Toggle certificate alerts"
                  />
                </div>
              </div>

              <div role="status" aria-live="polite">
                {statusMessage && (
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                    {statusMessage}
                  </p>
                )}
                {errorMessage && (
                  <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    {errorMessage}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    'Save Alert Preferences'
                  )}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={testingChannel !== null}
                  onClick={() => void handleSendTest('EMAIL')}
                >
                  <Send className="h-3.5 w-3.5" />
                  {testingChannel === 'EMAIL' ? 'Sending...' : 'Test Email'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={testingChannel !== null}
                  onClick={() => void handleSendTest('WHATSAPP')}
                >
                  <Send className="h-3.5 w-3.5" />
                  {testingChannel === 'WHATSAPP' ? 'Sending...' : 'Test WhatsApp'}
                </Button>
              </div>
            </form>

            {data && data.recentLogs.length > 0 && (
              <div className="space-y-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Recent Delivery Log ({data.recentLogs.length})
                </h3>
                <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                  {data.recentLogs.slice(0, 5).map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-zinc-900 dark:text-zinc-100">
                          {log.subject}
                        </span>
                        <span className="ml-2 font-mono text-[11px] text-zinc-500">
                          {log.channel} → {log.recipient}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant={
                            log.status === 'SENT'
                              ? 'success'
                              : log.status === 'FAILED'
                                ? 'danger'
                                : log.status === 'LOG_ONLY'
                                  ? 'warning'
                                  : 'neutral'
                          }
                        >
                          {log.status} · {log.provider}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
