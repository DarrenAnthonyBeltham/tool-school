const PUBLIC_API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'
).replace(/\/+$/, '');

export class ClientApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  public constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ClientApiError';
    this.status = status;
    this.code = code;
  }
}

export function getPublicApiUrl(): string {
  return PUBLIC_API_URL;
}

export async function apiClientFetch<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const response = await fetch(`${PUBLIC_API_URL}${normalizedPath}`, {
    ...init,
    headers,
    credentials: 'include'
  });

  if (!response.ok) {
    let code = 'INTERNAL_ERROR';
    let message = `Request failed with status ${response.status}`;

    try {
      const payload = (await response.json()) as {
        error?: { code?: string; message?: string };
        message?: string;
      };
      if (payload.error?.code) {
        code = payload.error.code;
      }
      if (payload.error?.message) {
        message = payload.error.message;
      } else if (payload.message) {
        message = payload.message;
      }
    } catch {
      message = response.statusText || message;
    }

    throw new ClientApiError(response.status, code, message);
  }

  return (await response.json()) as T;
}