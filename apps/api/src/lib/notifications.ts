import { notificationLogs, notificationPreferences, users } from '@tool-school/db';
import {
  normalizeWhatsappPhone,
  type NotificationChannel,
  type NotificationEventType,
  type NotificationStatus
} from '@tool-school/shared';
import { eq } from 'drizzle-orm';
import { env } from '../env';
import { db } from './db';
import { fetchWithTimeout, fetchWithTimeoutAndRetry } from './http-client';
import { rootLogger } from './logger';
import {
  checkWorkerHeartbeat,
  enqueueNotificationJob,
  type NotificationJobData,
  type NotificationReceiptInfo
} from './queue';
import { redis } from './redis';
import { captureApiException } from './sentry';
import { buildUnsubscribeUrl } from './signed-tokens';

const notifyLogger = rootLogger.child({ module: 'notifications' });

export type LifecycleNotificationPayload = NotificationJobData;

export interface NotificationDeliveryResult {
  channel: NotificationChannel;
  status: NotificationStatus;
  provider: string;
  providerRef: string | null;
  errorMessage: string | null;
  deduplicated?: boolean;
  fallbackUsed?: boolean;
}

export function getNotificationProviderStatus() {
  if (env.NODE_ENV === 'test') {
    return {
      emailConfigured: false,
      emailProvider: 'LOG_ONLY',
      whatsappConfigured: false,
      whatsappProvider: 'LOG_ONLY'
    };
  }

  const emailConfigured = Boolean(
    env.RESEND_API_KEY && !env.RESEND_API_KEY.includes('replace-me')
  );
  const fonnteConfigured = Boolean(
    env.FONNTE_API_TOKEN && !env.FONNTE_API_TOKEN.includes('replace-me')
  );
  const cloudConfigured = Boolean(
    env.WHATSAPP_CLOUD_ACCESS_TOKEN &&
      env.WHATSAPP_CLOUD_PHONE_NUMBER_ID &&
      !env.WHATSAPP_CLOUD_ACCESS_TOKEN.includes('replace-me')
  );

  return {
    emailConfigured,
    emailProvider: emailConfigured ? 'RESEND' : 'LOG_ONLY',
    whatsappConfigured: fonnteConfigured || cloudConfigured,
    whatsappProvider: fonnteConfigured
      ? 'FONNTE'
      : cloudConfigured
        ? 'WHATSAPP_CLOUD'
        : 'LOG_ONLY'
  };
}

export async function sendTransactionalAuthEmail(params: {
  to: string;
  subject: string;
  textBody: string;
  htmlBody: string;
}): Promise<void> {
  const status = getNotificationProviderStatus();
  if (!status.emailConfigured || !env.RESEND_API_KEY) {
    notifyLogger.info(
      { to: params.to, subject: params.subject, preview: params.textBody },
      'auth_email_log_only'
    );
    return;
  }

  try {
    const response = await fetchWithTimeoutAndRetry('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [params.to],
        subject: params.subject,
        text: params.textBody,
        html: params.htmlBody
      }),
      timeoutMs: 12_000,
      maxRetries: 1
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      notifyLogger.error(
        { to: params.to, status: response.status, error: errText.slice(0, 240) },
        'auth_email_send_failed'
      );
    }
  } catch (error) {
    notifyLogger.error({ err: error, to: params.to }, 'auth_email_send_exception');
  }
}

export function getWhatsappTemplateName(eventType: NotificationEventType): string {
  switch (eventType) {
    case 'WELCOME_ENROLLMENT':
      return env.WHATSAPP_TEMPLATE_WELCOME;
    case 'LAB_COMPLETED':
      return env.WHATSAPP_TEMPLATE_LAB_COMPLETED;
    case 'CERTIFICATE_ISSUED':
      return env.WHATSAPP_TEMPLATE_CERTIFICATE;
    case 'PROGRESS_NUDGE':
      return env.WHATSAPP_TEMPLATE_NUDGE;
  }
}

export function buildWhatsappCloudTemplatePayload(params: {
  phone: string;
  eventType: NotificationEventType;
  templateParams: string[];
}) {
  const safeParams = params.templateParams
    .slice(0, 4)
    .map((value) => value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 180) || 'Tool School');

  return {
    messaging_product: 'whatsapp' as const,
    to: params.phone,
    type: 'template' as const,
    template: {
      name: getWhatsappTemplateName(params.eventType),
      language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE },
      components: [
        {
          type: 'body' as const,
          parameters: safeParams.map((text) => ({
            type: 'text' as const,
            text
          }))
        }
      ]
    }
  };
}

export function buildIsoWeekKey(date: Date = new Date()): string {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function buildChannelIdempotencyKey(
  baseKey: string | undefined,
  channel: NotificationChannel,
  isLiveProvider: boolean
): string | null {
  if (!baseKey) {
    return null;
  }
  const mode = isLiveProvider ? 'LIVE' : 'LOG_ONLY';
  return `${baseKey}:${channel}:${mode}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatIdrPlain(amountIdr: number): string {
  if (amountIdr <= 0) {
    return 'Free (Rp 0)';
  }
  return `Rp ${new Intl.NumberFormat('id-ID').format(amountIdr)}`;
}

function buildManagePreferencesUrl(): string {
  return `${env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '')}/billing#notifications`;
}

function buildTextBodyWithFooter(params: {
  textBody: string;
  receipt?: NotificationReceiptInfo;
  actionUrl?: string;
  actionLabel?: string;
  unsubscribeUrl?: string;
}): string {
  const lines = [params.textBody];

  if (params.receipt) {
    lines.push(
      '',
      'Order Receipt:',
      `- Item: ${params.receipt.itemTitle}`,
      `- Order ID: ${params.receipt.orderId}`,
      `- Total: ${formatIdrPlain(params.receipt.amountIdr)}`,
      `- Download Invoice PDF (7-day link): ${params.receipt.invoiceUrl}`
    );
  }

  if (params.actionUrl) {
    lines.push('', `${params.actionLabel ?? 'Open in Tool School'}: ${params.actionUrl}`);
  }

  lines.push('', `Manage notification preferences: ${buildManagePreferencesUrl()}`);
  if (params.unsubscribeUrl) {
    lines.push(`Unsubscribe from email alerts: ${params.unsubscribeUrl}`);
  }

  return lines.join('\n');
}

function buildDefaultEmailHtml(params: {
  subject: string;
  textBody: string;
  receipt?: NotificationReceiptInfo;
  actionUrl?: string;
  actionLabel?: string;
  unsubscribeUrl?: string;
}): string {
  const manageUrl = buildManagePreferencesUrl();
  const paragraphs = params.textBody
    .split('\n\n')
    .map(
      (block) =>
        `<p style="margin:0 0 14px;color:#3f3f46;font-size:14px;line-height:1.65;">${escapeHtml(block).replace(/\n/g, '<br/>')}</p>`
    )
    .join('');

  const receiptHtml = params.receipt
    ? [
        '<div style="margin:16px 0;padding:14px 16px;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px;">',
        '<p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#4f46e5;">Order Receipt</p>',
        `<p style="margin:0 0 4px;font-size:13px;color:#18181b;"><strong>Item:</strong> ${escapeHtml(params.receipt.itemTitle)}</p>`,
        `<p style="margin:0 0 4px;font-size:13px;color:#3f3f46;"><strong>Order ID:</strong> <code style="font-family:monospace;">${escapeHtml(params.receipt.orderId)}</code></p>`,
        `<p style="margin:0 0 10px;font-size:13px;color:#3f3f46;"><strong>Amount:</strong> ${escapeHtml(formatIdrPlain(params.receipt.amountIdr))}</p>`,
        `<a href="${escapeHtml(params.receipt.invoiceUrl)}" style="display:inline-block;font-size:12px;font-weight:600;color:#4f46e5;text-decoration:underline;">Download PDF Invoice (Valid 7 Days)</a>`,
        '</div>'
      ].join('')
    : '';

  const ctaHtml = params.actionUrl
    ? `<p style="margin:18px 0 0;"><a href="${escapeHtml(params.actionUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;font-weight:600;font-size:13px;padding:10px 16px;border-radius:8px;text-decoration:none;">${escapeHtml(params.actionLabel ?? 'Open in Tool School')}</a></p>`
    : '';

  return [
    '<div style="font-family:Inter,system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#fafafa;border-radius:12px;border:1px solid #e4e4e7;">',
    '<div style="display:flex;align-items:center;gap:8px;margin-bottom:20px;">',
    '<span style="display:inline-block;background:#4f46e5;color:#ffffff;font-weight:700;font-size:12px;padding:6px 10px;border-radius:6px;font-family:monospace;">&gt;_</span>',
    '<span style="font-weight:700;font-size:15px;color:#18181b;">Tool School</span>',
    '</div>',
    `<h1 style="margin:0 0 14px;font-size:18px;color:#18181b;">${escapeHtml(params.subject)}</h1>`,
    paragraphs,
    receiptHtml,
    ctaHtml,
    '<hr style="border:none;border-top:1px solid #e4e4e7;margin:20px 0;"/>',
    `<p style="margin:0;color:#71717a;font-size:12px;">Manage Email &amp; WhatsApp alerts in your <a href="${escapeHtml(manageUrl)}" style="color:#4f46e5;text-decoration:underline;">Billing &amp; Notification Settings</a>.${params.unsubscribeUrl ? ` Prefer to stop email entirely? <a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#4f46e5;text-decoration:underline;">Unsubscribe with one click</a>.` : ''}</p>`,
    '</div>'
  ].join('');
}

async function sendEmailViaProvider(params: {
  to: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  unsubscribeUrl: string;
}): Promise<{
  status: NotificationStatus;
  provider: string;
  providerRef: string | null;
  errorMessage: string | null;
}> {
  const providerStatus = getNotificationProviderStatus();
  if (!providerStatus.emailConfigured || !env.RESEND_API_KEY) {
    return {
      status: 'LOG_ONLY',
      provider: 'LOG_ONLY',
      providerRef: `log-email-${Date.now()}`,
      errorMessage: 'RESEND_API_KEY is not configured; delivery logged only'
    };
  }

  try {
    const response = await fetchWithTimeout(
      'https://api.resend.com/emails',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: env.EMAIL_FROM,
          to: [params.to],
          subject: params.subject,
          text: params.textBody,
          html: params.htmlBody,
          headers: {
            'List-Unsubscribe': `<${params.unsubscribeUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
          }
        })
      },
      12_000
    );

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return {
        status: 'FAILED',
        provider: 'RESEND',
        providerRef: null,
        errorMessage: `Resend API error ${response.status}: ${errText.slice(0, 240)}`
      };
    }

    const data = (await response.json()) as { id?: string };
    return {
      status: 'SENT',
      provider: 'RESEND',
      providerRef: data.id ?? null,
      errorMessage: null
    };
  } catch (error) {
    return {
      status: 'FAILED',
      provider: 'RESEND',
      providerRef: null,
      errorMessage: String(error).slice(0, 240)
    };
  }
}

async function sendWhatsappViaProvider(params: {
  phone: string;
  eventType: NotificationEventType;
  message: string;
  templateParams: string[];
}): Promise<{
  status: NotificationStatus;
  provider: string;
  providerRef: string | null;
  errorMessage: string | null;
}> {
  const providerStatus = getNotificationProviderStatus();
  if (!providerStatus.whatsappConfigured) {
    return {
      status: 'LOG_ONLY',
      provider: 'LOG_ONLY',
      providerRef: `log-wa-${Date.now()}`,
      errorMessage: 'WhatsApp provider credentials are not configured; delivery logged only'
    };
  }

  if (providerStatus.whatsappProvider === 'FONNTE' && env.FONNTE_API_TOKEN) {
    try {
      const response = await fetchWithTimeout(
        'https://api.fonnte.com/send',
        {
          method: 'POST',
          headers: {
            Authorization: env.FONNTE_API_TOKEN,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            target: params.phone,
            message: params.message
          })
        },
        12_000
      );

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        return {
          status: 'FAILED',
          provider: 'FONNTE',
          providerRef: null,
          errorMessage: `Fonnte error ${response.status}: ${errText.slice(0, 240)}`
        };
      }

      const data = (await response.json()) as { id?: string[] | string; status?: boolean };
      const ref = Array.isArray(data.id) ? data.id[0] ?? null : (data.id ?? null);
      return {
        status: data.status === false ? 'FAILED' : 'SENT',
        provider: 'FONNTE',
        providerRef: ref ? String(ref) : null,
        errorMessage: data.status === false ? 'Fonnte rejected message' : null
      };
    } catch (error) {
      return {
        status: 'FAILED',
        provider: 'FONNTE',
        providerRef: null,
        errorMessage: String(error).slice(0, 240)
      };
    }
  }

  if (env.WHATSAPP_CLOUD_ACCESS_TOKEN && env.WHATSAPP_CLOUD_PHONE_NUMBER_ID) {
    try {
      const templatePayload = buildWhatsappCloudTemplatePayload({
        phone: params.phone,
        eventType: params.eventType,
        templateParams: params.templateParams
      });

      const response = await fetchWithTimeout(
        `https://graph.facebook.com/v21.0/${env.WHATSAPP_CLOUD_PHONE_NUMBER_ID}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.WHATSAPP_CLOUD_ACCESS_TOKEN}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(templatePayload)
        },
        12_000
      );

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        notifyLogger.error(
          {
            status: response.status,
            templateName: templatePayload.template.name,
            metaErrorBody: errText.slice(0, 500)
          },
          'whatsapp_cloud_template_send_failed'
        );
        return {
          status: 'FAILED',
          provider: 'WHATSAPP_CLOUD',
          providerRef: null,
          errorMessage: `WhatsApp Cloud template (${templatePayload.template.name}) error ${response.status}: ${errText.slice(0, 240)}`
        };
      }

      const data = (await response.json()) as { messages?: Array<{ id?: string }> };
      return {
        status: 'SENT',
        provider: 'WHATSAPP_CLOUD',
        providerRef: data.messages?.[0]?.id ?? null,
        errorMessage: null
      };
    } catch (error) {
      return {
        status: 'FAILED',
        provider: 'WHATSAPP_CLOUD',
        providerRef: null,
        errorMessage: String(error).slice(0, 240)
      };
    }
  }

  return {
    status: 'LOG_ONLY',
    provider: 'LOG_ONLY',
    providerRef: null,
    errorMessage: 'WhatsApp provider not configured; logged only'
  };
}

function isEventEnabledForPrefs(
  eventType: NotificationEventType,
  prefs: {
    enrollmentAlerts: boolean;
    progressNudges: boolean;
    certificateAlerts: boolean;
  }
): boolean {
  switch (eventType) {
    case 'WELCOME_ENROLLMENT':
      return prefs.enrollmentAlerts;
    case 'LAB_COMPLETED':
    case 'PROGRESS_NUDGE':
      return prefs.progressNudges;
    case 'CERTIFICATE_ISSUED':
      return prefs.certificateAlerts;
  }
}

async function claimChannelIdempotency(channelKey: string | null): Promise<boolean> {
  if (!channelKey) {
    return true;
  }

  const existing = await db
    .select({ id: notificationLogs.id })
    .from(notificationLogs)
    .where(eq(notificationLogs.idempotencyKey, channelKey))
    .limit(1);

  if (existing[0]) {
    return false;
  }

  try {
    const lockResult = await redis.set(
      `ts:notif:lock:${channelKey}`,
      '1',
      'EX',
      300,
      'NX'
    );
    if (lockResult !== 'OK') {
      return false;
    }
  } catch {
    return true;
  }

  return true;
}

async function releaseChannelIdempotency(channelKey: string | null): Promise<void> {
  if (!channelKey) {
    return;
  }
  try {
    await redis.del(`ts:notif:lock:${channelKey}`);
  } catch {
    void 0;
  }
}

export async function dispatchLifecycleNotification(
  payload: LifecycleNotificationPayload,
  options?: { throwOnProviderFailure?: boolean }
): Promise<NotificationDeliveryResult[]> {
  try {
    const [userRows, prefRows] = await Promise.all([
      db
        .select({
          id: users.id,
          email: users.email,
          name: users.name
        })
        .from(users)
        .where(eq(users.id, payload.userId))
        .limit(1),
      db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, payload.userId))
        .limit(1)
    ]);

    const user = userRows[0];
    if (!user) {
      return [];
    }

    const prefs = prefRows[0] ?? {
      userId: user.id,
      emailEnabled: true,
      whatsappEnabled: false,
      whatsappPhone: null,
      enrollmentAlerts: true,
      progressNudges: true,
      certificateAlerts: true
    };

    const isTransactionalEmail =
      (payload.eventType === 'WELCOME_ENROLLMENT' && Boolean(payload.receipt)) ||
      payload.eventType === 'CERTIFICATE_ISSUED';

    if (
      !payload.force &&
      !isTransactionalEmail &&
      !isEventEnabledForPrefs(payload.eventType, prefs)
    ) {
      return [];
    }

    const providerStatus = getNotificationProviderStatus();
    const requestedChannels = payload.channels ?? ['EMAIL', 'WHATSAPP'];
    const results: NotificationDeliveryResult[] = [];
    const unsubscribeUrl = buildUnsubscribeUrl(user.id);
    const composedText = buildTextBodyWithFooter({
      textBody: payload.textBody,
      receipt: payload.receipt,
      actionUrl: payload.actionUrl,
      actionLabel: payload.actionLabel,
      unsubscribeUrl
    });
    const bodyPreview = payload.textBody.slice(0, 280);
    const providerFailures: string[] = [];
    let emailAlreadyAttempted = false;

    const sendAndLogEmail = async (isFallback: boolean) => {
      emailAlreadyAttempted = true;
      const baseKey = isFallback && payload.idempotencyKey
        ? `${payload.idempotencyKey}:WA_FALLBACK`
        : payload.idempotencyKey;
      const channelKey = buildChannelIdempotencyKey(
        baseKey,
        'EMAIL',
        providerStatus.emailConfigured
      );
      const canProceed = await claimChannelIdempotency(channelKey);
      if (!canProceed) {
        results.push({
          channel: 'EMAIL',
          status: 'SKIPPED',
          provider: 'DEDUPLICATED',
          providerRef: null,
          errorMessage: null,
          deduplicated: true,
          fallbackUsed: isFallback || undefined
        });
        return;
      }

      let delivery: {
        status: NotificationStatus;
        provider: string;
        providerRef: string | null;
        errorMessage: string | null;
      };
      try {
        delivery = await sendEmailViaProvider({
          to: user.email,
          subject: payload.subject,
          textBody: composedText,
          unsubscribeUrl,
          htmlBody:
            payload.htmlBody ??
            buildDefaultEmailHtml({
              subject: payload.subject,
              textBody: payload.textBody,
              receipt: payload.receipt,
              actionUrl: payload.actionUrl,
              actionLabel: payload.actionLabel,
              unsubscribeUrl
            })
        });

        await db
          .insert(notificationLogs)
          .values({
            userId: user.id,
            channel: 'EMAIL',
            eventType: payload.eventType,
            recipient: user.email,
            subject: payload.subject,
            bodyPreview,
            provider: delivery.provider,
            status: delivery.status,
            providerRef: delivery.providerRef,
            errorMessage: delivery.errorMessage,
            idempotencyKey: delivery.status === 'FAILED' ? null : channelKey
          })
          .onConflictDoNothing({ target: notificationLogs.idempotencyKey });
      } catch (err) {
        await releaseChannelIdempotency(channelKey);
        throw err;
      }

      if (delivery.status === 'FAILED') {
        await releaseChannelIdempotency(channelKey);
        const errMsg = delivery.errorMessage ?? 'Email provider delivery failed';
        providerFailures.push(errMsg);
        captureApiException(new Error(errMsg), {
          channel: 'EMAIL',
          provider: delivery.provider,
          eventType: payload.eventType,
          userId: user.id
        });
      }

      results.push({
        channel: 'EMAIL',
        ...delivery,
        fallbackUsed: isFallback || undefined
      });
    };

    if (
      requestedChannels.includes('EMAIL') &&
      (payload.force || isTransactionalEmail || prefs.emailEnabled)
    ) {
      await sendAndLogEmail(false);
    }

    const normalizedPhone = normalizeWhatsappPhone(prefs.whatsappPhone);
    if (
      requestedChannels.includes('WHATSAPP') &&
      normalizedPhone &&
      (payload.force || prefs.whatsappEnabled)
    ) {
      const channelKey = buildChannelIdempotencyKey(
        payload.idempotencyKey,
        'WHATSAPP',
        providerStatus.whatsappConfigured
      );
      const canProceed = await claimChannelIdempotency(channelKey);
      if (!canProceed) {
        results.push({
          channel: 'WHATSAPP',
          status: 'SKIPPED',
          provider: 'DEDUPLICATED',
          providerRef: null,
          errorMessage: null,
          deduplicated: true
        });
      } else {
        const waMessage = `*${payload.subject}*\n\n${composedText}`;
        const templateParams = payload.templateParams ?? [
          user.name,
          payload.subject,
          payload.actionUrl ?? buildManagePreferencesUrl()
        ];
        let delivery: {
          status: NotificationStatus;
          provider: string;
          providerRef: string | null;
          errorMessage: string | null;
        };
        try {
          delivery = await sendWhatsappViaProvider({
            phone: normalizedPhone,
            eventType: payload.eventType,
            message: waMessage,
            templateParams
          });

          await db
            .insert(notificationLogs)
            .values({
              userId: user.id,
              channel: 'WHATSAPP',
              eventType: payload.eventType,
              recipient: normalizedPhone,
              subject: payload.subject,
              bodyPreview,
              provider: delivery.provider,
              status: delivery.status,
              providerRef: delivery.providerRef,
              errorMessage: delivery.errorMessage,
              idempotencyKey: delivery.status === 'FAILED' ? null : channelKey
            })
            .onConflictDoNothing({ target: notificationLogs.idempotencyKey });
        } catch (err) {
          await releaseChannelIdempotency(channelKey);
          throw err;
        }

        if (delivery.status === 'FAILED') {
          await releaseChannelIdempotency(channelKey);
          const errMsg = delivery.errorMessage ?? 'WhatsApp provider delivery failed';
          providerFailures.push(errMsg);
          captureApiException(new Error(errMsg), {
            channel: 'WHATSAPP',
            provider: delivery.provider,
            eventType: payload.eventType,
            userId: user.id
          });

          if (!emailAlreadyAttempted) {
            notifyLogger.warn(
              { userId: user.id, eventType: payload.eventType },
              'whatsapp_delivery_failed_falling_back_to_email'
            );
            await sendAndLogEmail(true);
          }
        }

        results.push({ channel: 'WHATSAPP', ...delivery });
      }
    }

    notifyLogger.info(
      {
        userId: user.id,
        eventType: payload.eventType,
        idempotencyKey: payload.idempotencyKey ?? null,
        deliveries: results.map((item) => ({
          channel: item.channel,
          provider: item.provider,
          status: item.status
        }))
      },
      'lifecycle_notification_dispatched'
    );

    if (options?.throwOnProviderFailure && providerFailures.length > 0) {
      throw new Error(providerFailures.join('; '));
    }

    return results;
  } catch (error) {
    notifyLogger.warn(
      { err: error, userId: payload.userId, eventType: payload.eventType },
      'lifecycle_notification_failed'
    );
    captureApiException(error, {
      userId: payload.userId,
      eventType: payload.eventType,
      idempotencyKey: payload.idempotencyKey
    });
    if (options?.throwOnProviderFailure) {
      throw error;
    }
    return [];
  }
}

export async function enqueueLifecycleNotification(
  payload: LifecycleNotificationPayload
): Promise<void> {
  const shouldUseQueue =
    env.NODE_ENV === 'production' || (env.NODE_ENV !== 'test' && env.EMBED_WORKER);

  if (shouldUseQueue) {
    const workerAlive = env.EMBED_WORKER ? true : await checkWorkerHeartbeat();
    if (workerAlive) {
      try {
        await enqueueNotificationJob(payload);
        return;
      } catch (error) {
        notifyLogger.warn(
          { err: error, userId: payload.userId, eventType: payload.eventType },
          'notification_queue_enqueue_failed_falling_back_to_direct'
        );
        captureApiException(error, {
          userId: payload.userId,
          eventType: payload.eventType
        });
      }
    } else {
      notifyLogger.error(
        { userId: payload.userId, eventType: payload.eventType },
        'worker_heartbeat_missing_falling_back_to_direct'
      );
    }
  }

  await dispatchLifecycleNotification(payload);
}
