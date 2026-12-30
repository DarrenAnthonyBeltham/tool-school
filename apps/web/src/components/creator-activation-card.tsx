'use client';

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@tool-school/ui';
import { CheckCircle2, PenSquare, Upload, Wallet, Wrench } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';

export function CreatorActivationCard({
  redirectToStudio = false
}: {
  redirectToStudio?: boolean;
}) {
  const router = useRouter();
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [isActivating, setIsActivating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleActivate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!acceptedTerms) {
      setErrorMessage('Please accept the Creator Studio SLA and authoring terms first.');
      return;
    }

    setIsActivating(true);
    setErrorMessage(null);

    try {
      await apiClientFetch('/api/me/become-creator', {
        method: 'POST',
        body: JSON.stringify({ acceptedTerms: true })
      });
      if (redirectToStudio) {
        router.push('/studio');
      }
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError
          ? error.message
          : 'Unable to activate Creator Studio right now.'
      );
    } finally {
      setIsActivating(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <PenSquare className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]" strokeWidth={1.5} />
            Publish engineering playbooks on Tool School
          </CardTitle>
          <Badge variant="accent">90% Creator Share</Badge>
        </div>
        <CardDescription>
          Unlock Creator Studio to author Markdown technical courses, attach reference PDFs, index
          chapters for the AI Tutor, and verify student lab builds.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="grid gap-2.5 text-xs text-zinc-600 sm:grid-cols-3 dark:text-zinc-300">
          <li className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>Keep 90% net revenue on every course sale with transparent ledger payouts.</span>
          </li>
          <li className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <Upload className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span>Split Markdown editor, direct-to-S3 PDF uploads, and automatic pgvector RAG.</span>
          </li>
          <li className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
            <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>Design hands-on deliverable labs and issue verifiable completion certificates.</span>
          </li>
        </ul>

        <form onSubmit={(event) => void handleActivate(event)} className="space-y-3">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-zinc-200 p-3 text-xs leading-relaxed text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(event) => setAcceptedTerms(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-indigo-600"
            />
            <span>
              I agree to publish original technical material and review enrolled learner lab
              submissions within the <strong>48-hour Creator SLA</strong>.
            </span>
          </label>

          {errorMessage && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {errorMessage}
            </p>
          )}

          <Button type="submit" disabled={isActivating || !acceptedTerms}>
            <CheckCircle2 className="h-4 w-4" />
            {isActivating ? 'Activating Creator Studio...' : 'Activate Creator Studio'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
