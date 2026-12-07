import { revalidateRequestSchema } from '@tool-school/shared';
import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  const expectedSecret =
    process.env.REVALIDATE_SECRET ?? 'dev-revalidate-secret-change-me';
  const providedSecret = request.headers.get('x-revalidate-secret');

  if (!providedSecret || providedSecret !== expectedSecret) {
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