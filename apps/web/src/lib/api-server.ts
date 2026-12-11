import type { SessionUser } from '@tool-school/shared';
import { cookies } from 'next/headers';
import { cache } from 'react';
import type { SessionMeResponse } from './api-types';

function getServerApiBaseUrl(): string {
  return (
    process.env.INTERNAL_API_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    'http://localhost:4000'
  ).replace(/\/+$/, '');
}

function normalizePath(path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
}

async function fetchWithDevRetry(
  url: string,
  init: RequestInit & { next?: { revalidate?: number; tags?: string[] } }
): Promise<Response> {
  const maxAttempts = process.env.NODE_ENV === 'development' ? 4 : 1;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fetch(url, init);
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
      }
    }
  }

  throw new Error(`Failed to reach API at ${url}: ${String(lastError)}`);
}

export async function apiPublicServerFetch<T>(
  path: string,
  options?: { revalidate?: number; tags?: string[] }
): Promise<T | null> {
  const url = `${getServerApiBaseUrl()}${normalizePath(path)}`;
  const response = await fetchWithDevRetry(url, {
    next: {
      revalidate: options?.revalidate,
      tags: options?.tags
    }
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`API public request failed (${response.status}) for ${url}`);
  }

  return (await response.json()) as T;
}

export async function apiAuthServerFetch<T>(path: string): Promise<T | null> {
  const cookieStore = await cookies();
  const serializedCookies = cookieStore
    .getAll()
    .map((item) => `${item.name}=${item.value}`)
    .join('; ');

  const url = `${getServerApiBaseUrl()}${normalizePath(path)}`;
  const response = await fetchWithDevRetry(url, {
    headers: serializedCookies ? { cookie: serializedCookies } : undefined,
    cache: 'no-store'
  });

  if (response.status === 401 || response.status === 403 || response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`API authenticated request failed (${response.status}) for ${url}`);
  }

  return (await response.json()) as T;
}

export const getServerSession = cache(async (): Promise<SessionUser | null> => {
  try {
    const data = await apiAuthServerFetch<SessionMeResponse>('/api/me');
    return data?.user ?? null;
  } catch {
    return null;
  }
});