'use client';

import type { AnalyticsEventName } from '@tool-school/shared';
import { getPublicApiUrl } from './api-client';

const SESSION_KEY_STORAGE = 'ts_analytics_session_key';
const REFERRAL_STORAGE_KEY = 'ts_pending_referral_code';
const ATTRIBUTION_STORAGE_KEY = 'ts_first_touch_attribution';

const UTM_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term'
] as const;

function getOrCreateSessionKey(): string {
  if (typeof window === 'undefined') {
    return 'ssr';
  }
  const existing = sessionStorage.getItem(SESSION_KEY_STORAGE);
  if (existing) {
    return existing;
  }
  const created =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  sessionStorage.setItem(SESSION_KEY_STORAGE, created);
  return created;
}

export function getOrCaptureAttribution(): Record<string, string> {
  if (typeof window === 'undefined') {
    return {};
  }

  let stored: Record<string, string> = {};
  try {
    const raw = sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    if (raw) {
      stored = JSON.parse(raw) as Record<string, string>;
    }
  } catch {
    stored = {};
  }

  const params = new URLSearchParams(window.location.search);
  let updated = false;

  for (const key of UTM_PARAMS) {
    const value = params.get(key)?.trim();
    if (value && !stored[key]) {
      stored[key] = value.slice(0, 120);
      updated = true;
    }
  }

  if (!stored.referrer && document.referrer) {
    try {
      const refUrl = new URL(document.referrer);
      if (refUrl.origin !== window.location.origin) {
        stored.referrer = refUrl.hostname.slice(0, 120);
        updated = true;
      }
    } catch {
      void 0;
    }
  }

  if (updated) {
    try {
      sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(stored));
    } catch {
      void 0;
    }
  }

  return stored;
}

export function trackAnalyticsEvent(params: {
  eventName: AnalyticsEventName;
  courseId?: string;
  courseSlug?: string;
  metadata?: Record<string, unknown>;
}): void {
  if (typeof window === 'undefined') {
    return;
  }

  const sessionKey = getOrCreateSessionKey();
  const attribution = getOrCaptureAttribution();
  const mergedMetadata = {
    ...attribution,
    ...(params.metadata ?? {})
  };

  const payload = JSON.stringify({
    eventName: params.eventName,
    courseId: params.courseId,
    courseSlug: params.courseSlug,
    sessionKey,
    metadata: Object.keys(mergedMetadata).length > 0 ? mergedMetadata : undefined
  });

  const targetUrl = `${getPublicApiUrl()}/api/analytics/events`;
  void fetch(targetUrl, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: true
  }).catch(() => undefined);

  const plausible = (window as unknown as {
    plausible?: (name: string, options?: { props?: Record<string, unknown> }) => void;
  }).plausible;
  if (typeof plausible === 'function') {
    plausible(params.eventName, {
      props: {
        ...(params.courseSlug ? { courseSlug: params.courseSlug } : {}),
        ...mergedMetadata
      }
    });
  }
}

export function captureReferralFromLocation(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  getOrCaptureAttribution();
  const params = new URLSearchParams(window.location.search);
  const code = params.get('ref')?.trim().toUpperCase();
  if (code && code.length >= 4 && code.length <= 32) {
    sessionStorage.setItem(REFERRAL_STORAGE_KEY, code);
    return code;
  }
  return sessionStorage.getItem(REFERRAL_STORAGE_KEY);
}

export async function claimPendingReferralIfAny(): Promise<void> {
  if (typeof window === 'undefined') {
    return;
  }
  const code = sessionStorage.getItem(REFERRAL_STORAGE_KEY);
  if (!code) {
    return;
  }
  try {
    const res = await fetch(`${getPublicApiUrl()}/api/billing/referral/claim`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ referralCode: code })
    });
    if (res.ok) {
      sessionStorage.removeItem(REFERRAL_STORAGE_KEY);
      trackAnalyticsEvent({
        eventName: 'referral_signup',
        metadata: { referralCode: code }
      });
    }
  } catch {
    void 0;
  }
}
