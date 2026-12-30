'use client';

import {
  canExportStudyNotes,
  canUseChapterSummary,
  type ChapterSummaryPayload,
  type PlanTier
} from '@tool-school/shared';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@tool-school/ui';
import {
  AlertTriangle,
  ArrowUpRight,
  Brain,
  CheckCircle2,
  Download,
  FileText,
  HelpCircle,
  Loader2,
  Lock,
  RotateCcw
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';

interface ChapterSummaryApiResponse {
  summary: ChapterSummaryPayload;
  planTier: PlanTier;
  canExport: boolean;
  usage: {
    model: string;
    promptTokens: number;
    completionTokens: number;
    costUsd: string;
  };
}

function buildMarkdownStudySheet(
  courseTitle: string,
  summary: ChapterSummaryPayload
): string {
  return [
    `# ${summary.chapterTitle}`,
    '',
    `> Course: ${courseTitle}`,
    '',
    '## TL;DR',
    summary.tldr,
    '',
    '## Key Takeaways',
    ...summary.keyTakeaways.map((item) => `- ${item}`),
    '',
    '## Mental Models',
    ...summary.mentalModels.map((item) => `- ${item}`),
    '',
    '## Production Gotchas',
    ...summary.productionGotchas.map((item) => `- ${item}`),
    '',
    '## Review Questions',
    ...summary.reviewQuestions.map((item, idx) => `${idx + 1}. ${item}`)
  ].join('\n');
}

export function ChapterSummaryDialog({
  courseId,
  courseTitle,
  chapterId,
  chapterSlug,
  chapterTitle,
  planTier
}: {
  courseId: string;
  courseTitle: string;
  chapterId: string;
  chapterSlug: string;
  chapterTitle: string;
  planTier: PlanTier;
}) {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState<ChapterSummaryPayload | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const hasAccess = canUseChapterSummary(planTier);
  const canExport = canExportStudyNotes(planTier);

  useEffect(() => {
    setSummary(null);
    setErrorMessage(null);
  }, [chapterId]);

  async function generateSummary() {
    if (!hasAccess) {
      return;
    }

    setIsGenerating(true);
    setErrorMessage(null);
    setSummary(null);

    try {
      const response = await apiClientFetch<ChapterSummaryApiResponse>('/api/ai/summary', {
        method: 'POST',
        body: JSON.stringify({ courseId, chapterId })
      });
      setSummary(response.summary);
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError
          ? error.message
          : 'Unable to generate chapter executive brief right now.'
      );
    } finally {
      setIsGenerating(false);
    }
  }

  function handleExportMarkdown() {
    if (!summary || !canExport) {
      return;
    }

    const markdown = buildMarkdownStudySheet(courseTitle, summary);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${chapterSlug}-study-sheet.md`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen && hasAccess && !summary && !isGenerating) {
          void generateSummary();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          {hasAccess ? (
            <FileText className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
          ) : (
            <Lock className="h-3.5 w-3.5 text-zinc-400" />
          )}
          Executive Brief
          {!hasAccess && (
            <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              PRO
            </span>
          )}
        </Button>
      </DialogTrigger>

      <DialogContent className="flex max-h-[88vh] max-w-2xl flex-col gap-0 overflow-hidden border-zinc-200 p-0 shadow-2xl focus:outline-none dark:border-zinc-800">
        <div className="shrink-0 border-b border-zinc-200 bg-zinc-50/80 px-6 py-5 pr-12 dark:border-zinc-800 dark:bg-zinc-900/70">
          <DialogHeader className="space-y-1 text-left">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-md border border-black/10 bg-[#f2efe9] text-[#1d4ed8] dark:border-white/10 dark:bg-[#24262b] dark:text-[#60a5fa]">
                <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
              </span>
              <DialogTitle className="text-base font-semibold tracking-tight text-[#1a1917] dark:text-[#eceae4]">
                Chapter executive brief
              </DialogTitle>
              <Badge variant="accent">{hasAccess ? `AI ${planTier}` : 'Builder Pro'}</Badge>
            </div>
            <DialogDescription className="line-clamp-1 text-xs text-zinc-500 dark:text-zinc-400">
              {chapterTitle}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {!hasAccess ? (
            <div className="space-y-5 py-4">
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-5 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                  Distill any chapter into a 60-second engineering brief
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  Upgrade to Builder Pro or Staff Max to generate structured chapter summaries containing TL;DR insights, mental models, production gotchas, and self-check review questions—plus one-click Markdown study sheet exports on Staff Max.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <Button size="sm" asChild>
                    <Link href="/pricing">
                      Upgrade to Builder Pro
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                  <Button size="sm" variant="outline" asChild>
                    <Link href="/billing">Manage Plan</Link>
                  </Button>
                </div>
              </div>
            </div>
          ) : isGenerating ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400" />
              </div>
              <p className="mt-4 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Synthesizing chapter executive brief...
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Extracting core takeaways, mental models, and production gotchas.
              </p>
            </div>
          ) : errorMessage ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              <span className="leading-relaxed">{errorMessage}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void generateSummary()}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          ) : summary ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                  Executive TL;DR
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-800 dark:text-zinc-100">
                  {summary.tldr}
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Key Takeaways
                </h3>
                <ul className="space-y-2">
                  {summary.keyTakeaways.map((item) => (
                    <li
                      key={item}
                      className="rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300"
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
                    <Brain className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    Mental Models
                  </h3>
                  <ul className="space-y-2 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                    {summary.mentalModels.map((item) => (
                      <li key={item}>• {item}</li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 dark:border-amber-500/25 dark:bg-amber-500/5">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    Production Gotchas
                  </h3>
                  <ul className="space-y-2 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                    {summary.productionGotchas.map((item) => (
                      <li key={item}>• {item}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  <HelpCircle className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  Self-Check Review Prompts
                </h3>
                <ol className="space-y-1.5 pl-4 text-xs leading-relaxed text-zinc-700 list-decimal dark:text-zinc-300">
                  {summary.reviewQuestions.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ol>
              </div>
            </div>
          ) : null}
        </div>

        {hasAccess && summary && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-zinc-200 bg-zinc-50/80 px-6 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/70">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isGenerating}
              onClick={() => void generateSummary()}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Regenerate
            </Button>

            {canExport ? (
              <Button type="button" size="sm" onClick={handleExportMarkdown}>
                <Download className="h-3.5 w-3.5" />
                Export Study Sheet (.md)
              </Button>
            ) : (
              <Button type="button" size="sm" variant="outline" asChild>
                <Link href="/pricing">
                  <Lock className="h-3.5 w-3.5" />
                  Export .md (Staff Max)
                </Link>
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
