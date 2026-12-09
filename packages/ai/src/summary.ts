import {
  chapterSummaryPayloadSchema,
  type ChapterSummaryPayload
} from '@tool-school/shared';
import { generateObject } from 'ai';
import { AI_TUNING } from './config';
import {
  createOpenRouterClient,
  estimateTokenCostUsd,
  hasRealOpenRouterKey
} from './openrouter';

export interface GenerateChapterSummaryResult {
  summary: ChapterSummaryPayload;
  model: string;
  promptTokens: number;
  completionTokens: number;
  costUsd: string;
}

function extractSentences(content: string): string[] {
  return content
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('```'))
    .map((line) =>
      line
        .replace(/^[-*+]\s+/, '')
        .replace(/^\d+\.\s+/, '')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .map((part) => part.trim())
    .filter((part) => part.length >= 24);
}

function extractHeadings(content: string): string[] {
  return Array.from(content.matchAll(/^#{1,3}\s+(.+)$/gm))
    .map((match) => match[1]?.trim() ?? '')
    .filter((heading) => heading.length > 0);
}

function buildFallbackSummary(
  chapterTitle: string,
  chapterContent: string
): ChapterSummaryPayload {
  const sentences = extractSentences(chapterContent);
  const headings = extractHeadings(chapterContent);

  const primaryTldr =
    sentences.slice(0, 2).join(' ') ||
    `${chapterTitle} covers core engineering invariants, architectural decisions, and practical implementation patterns for production workloads.`;

  const keyTakeaways = [
    sentences[0] ?? `Apply the primary architectural patterns established in ${chapterTitle}.`,
    sentences[1] ?? `Validate edge cases and invariants before rolling ${chapterTitle} patterns to production.`,
    sentences[2] ?? `Align data boundaries, indexing, and observability with the guarantees described in ${chapterTitle}.`,
    ...(sentences[3] ? [sentences[3]] : [])
  ].map((item) => (item.length > 220 ? `${item.slice(0, 217)}...` : item));

  const mentalModels = [
    headings[0]
      ? `Anchor design decisions around "${headings[0]}" to keep system invariants explicit.`
      : `Treat ${chapterTitle} as a contract between correctness guarantees and runtime performance.`,
    headings[1]
      ? `Evaluate every trade-off in "${headings[1]}" by measuring operational complexity against latency and reliability.`
      : `Separate hot-path execution from background maintenance to maintain predictable tail latency.`
  ];

  const productionGotchas = [
    `Skipping empirical verification or query plan inspection when implementing ${chapterTitle} leads to silent performance regressions.`,
    `Overlooking failure recovery, idempotency, or strict tenant boundaries introduces hard-to-reproduce incidents under concurrent load.`
  ];

  const reviewQuestions = [
    headings[0]
      ? `How would you defend the core trade-off introduced in "${headings[0]}" during a production design review?`
      : `What failure mode does ${chapterTitle} prevent, and what operational cost does it introduce?`,
    headings[1]
      ? `What metrics or query plans would prove that "${headings[1]}" is performing within target SLOs?`
      : `Which assumption in ${chapterTitle} breaks first at 10x traffic, and how would you mitigate it?`
  ];

  return chapterSummaryPayloadSchema.parse({
    chapterTitle,
    tldr: primaryTldr.slice(0, 420),
    keyTakeaways,
    mentalModels,
    productionGotchas,
    reviewQuestions
  });
}

export async function generateChapterSummary(params: {
  apiKey: string;
  model: string;
  appUrl?: string;
  courseTitle: string;
  chapterTitle: string;
  chapterContent: string;
}): Promise<GenerateChapterSummaryResult> {
  if (!hasRealOpenRouterKey(params.apiKey)) {
    const summary = buildFallbackSummary(params.chapterTitle, params.chapterContent);
    const promptTokens = Math.max(
      150,
      Math.ceil(params.chapterContent.length / AI_TUNING.charsPerTokenEstimate)
    );
    const completionTokens = 320;
    return {
      summary,
      model: `${params.model}:fallback`,
      promptTokens,
      completionTokens,
      costUsd: estimateTokenCostUsd(params.model, promptTokens, completionTokens)
    };
  }

  const openrouter = createOpenRouterClient({
    apiKey: params.apiKey,
    appUrl: params.appUrl
  });

  const { object, usage } = await generateObject({
    model: openrouter(params.model),
    schema: chapterSummaryPayloadSchema,
    system:
      'You are a principal engineering editor for Tool School. Distill the chapter into a sharp, high-signal executive brief grounded strictly in the provided text. Produce a concise TL;DR, 3-5 concrete takeaways, 2-3 reusable mental models, 2-3 production gotchas, and 2-3 self-check review questions.',
    prompt: `Course: ${params.courseTitle}\nChapter: ${params.chapterTitle}\n\nCHAPTER CONTENT:\n${params.chapterContent.slice(0, AI_TUNING.summaryMaxChapterChars)}`
  });

  const promptTokens = usage.promptTokens || 0;
  const completionTokens = usage.completionTokens || 0;

  return {
    summary: object,
    model: params.model,
    promptTokens,
    completionTokens,
    costUsd: estimateTokenCostUsd(params.model, promptTokens, completionTokens)
  };
}
