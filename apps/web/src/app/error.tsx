'use client';

import { Button, Card } from '@tool-school/ui';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';
import { captureWebException } from '@/lib/sentry-client';

export default function AppErrorBoundary({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    captureWebException(error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg items-center justify-center px-4 py-12">
      <Card className="w-full p-8 text-center">
        <AlertTriangle className="mx-auto h-7 w-7 text-rose-500" />
        <h1 className="mt-3 text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          Something went wrong
        </h1>
        <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
          {error.message || 'An unexpected rendering error occurred.'}
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Button type="button" size="sm" onClick={() => reset()}>
            <RotateCcw className="h-3.5 w-3.5" />
            Try Again
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href="/courses">Back to Catalog</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}