import { timingSafeEqual } from 'node:crypto';
import { revalidateRequestSchema } from '@tool-school/shared';
import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';

const DEV_FALLBACK_SECRET = 'dev-revalidate-secret-change-me';

function secretsMatch(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

export async function POST(request: Request) {
  const configuredSecret = process.env.REVALIDATE_SECRET?.trim();
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd && (!configuredSecret || configuredSecret === DEV_FALLBACK_SECRET)) {
    return NextResponse.json(
      { error: 'Revalidation secret is not configured' },
      { status: 503 }
    );
  }

  const expectedSecret = configuredSecret || DEV_FALLBACK_SECRET;
  const providedSecret = request.headers.get('x-revalidate-secret');

  if (!providedSecret || !secretsMatch(providedSecret, expectedSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = revalidateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid tags payload' }, { status: 400 });
  }

  for (const tag of parsed.data.tags) {
    revalidateTag(tag);
  }

  return NextResponse.json({
    revalidated: true,
    tags: parsed.data.tags,
    timestamp: new Date().toISOString()
  });
}
