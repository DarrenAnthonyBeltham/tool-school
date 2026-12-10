import { env } from '../env';
import { rootLogger } from './logger';

export async function triggerWebRevalidation(tags: string[]): Promise<void> {
  if (tags.length === 0 || env.NODE_ENV === 'test') {
    return;
  }

  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');

  try {
    const response = await fetch(`${appUrl}/api/revalidate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Revalidate-Secret': env.REVALIDATE_SECRET
      },
      body: JSON.stringify({ tags }),
      signal: AbortSignal.timeout(2500)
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