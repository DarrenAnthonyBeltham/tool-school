import { env } from '../env';
import { fetchWithTimeoutAndRetry } from './http-client';
import { rootLogger } from './logger';
import { invalidateCatalogCache } from './redis';

export async function triggerWebRevalidation(tags: string[]): Promise<void> {
  if (tags.length === 0) {
    return;
  }

  if (tags.some((tag) => tag === 'courses' || tag.startsWith('course:'))) {
    await invalidateCatalogCache();
  }

  if (env.NODE_ENV === 'test') {
    return;
  }

  const webBaseUrl = (env.INTERNAL_WEB_URL ?? env.NEXT_PUBLIC_APP_URL).replace(/\/+$/, '');

  try {
    const response = await fetchWithTimeoutAndRetry(`${webBaseUrl}/api/revalidate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Revalidate-Secret': env.REVALIDATE_SECRET
      },
      body: JSON.stringify({ tags }),
      timeoutMs: 3_000,
      maxRetries: 2,
      baseDelayMs: 250
    });

    if (!response.ok) {
      rootLogger.warn(
        { status: response.status, tags },
        'web_revalidation_non_ok_response'
      );
    }
  } catch (error) {
    rootLogger.warn({ err: error, tags }, 'web_revalidation_request_failed');
  }
}