import {
  autoQuizSchema,
  type AutoQuizPayload,
  type QuizQuestion
} from '@tool-school/shared';
import { generateObject } from 'ai';
import {
  createOpenRouterClient,
  estimateTokenCostUsd,
  hasRealOpenRouterKey
} from './openrouter';

export interface GenerateAutoQuizResult {
  quiz: AutoQuizPayload;
  model: string;
  promptTokens: number;
  completionTokens: number;
  costUsd: string;
}

function extractCleanStatements(chapterContent: string): string[] {
  const lines = chapterContent
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  const statements: string[] = [];
  for (const line of lines) {
    const cleanedLine = line
      .replace(/^[-*+]\s+/, '')
      .replace(/^\d+\.\s+/, '')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();

    const parts = cleanedLine
      .split(/(?<=[.!?])\s+/)
      .map((part) => part.trim())
      .filter((part) => part.length >= 25);

    statements.push(...parts);
  }

  return statements;
}

function buildFallbackChapterQuiz(
  chapterTitle: string,
  chapterContent: string
): AutoQuizPayload {
  const statements = extractCleanStatements(chapterContent);

  const headings = Array.from(chapterContent.matchAll(/^#{1,3}\s+(.+)$/gm))
    .map((match) => match[1]?.trim() ?? chapterTitle)
    .filter((item) => item.length > 0);

  const primaryHeading = headings[0] ?? chapterTitle;
  const fallbackFact =
    statements[0] ??
    `This chapter focuses on core architectural principles in ${chapterTitle}.`;

  const questions: QuizQuestion[] = Array.from({ length: 5 }, (_, index) => {
    const fact = statements[index % Math.max(1, statements.length)] ?? fallbackFact;
    const heading = headings[index % Math.max(1, headings.length)] ?? primaryHeading;
    const clippedFact = fact.length > 150 ? `${fact.slice(0, 147)}...` : fact;

    const distractors = [
      `Bypassing validation and persisting untrusted client input directly is recommended under ${heading}.`,
      `The chapter recommends removing database indexes and relying on full table scans at scale.`,
      `This architectural trade-off is ignored because ${chapterTitle} avoids transactional guarantees.`
    ];

    const correctOptionIndex = (index + 1) % 4;
    const options: string[] = [];
    let distractorCursor = 0;

    for (let slot = 0; slot < 4; slot += 1) {
      if (slot === correctOptionIndex) {
        options.push(clippedFact);
      } else {
        options.push(distractors[distractorCursor] ?? distractors[0] ?? '');
        distractorCursor += 1;
      }
    }

    return {
      id: `q-${index + 1}`,
      question: `Under "${heading}", which statement accurately captures the material in ${chapterTitle}?`,
      options,
      correctOptionIndex,
      explanation: `The section "${heading}" establishes this point directly: ${clippedFact}`,
      citationHeading: heading
    };
  });

  return autoQuizSchema.parse({
    chapterTitle,
    questions
  });
}

export async function generateChapterAutoQuiz(params: {
  apiKey: string;
  model: string;
  appUrl?: string;
  courseTitle: string;
  chapterTitle: string;
  chapterContent: string;
}): Promise<GenerateAutoQuizResult> {
  if (!hasRealOpenRouterKey(params.apiKey)) {
    const quiz = buildFallbackChapterQuiz(params.chapterTitle, params.chapterContent);
    const promptTokens = Math.max(120, Math.ceil(params.chapterContent.length / 4));
    const completionTokens = 380;
    return {
      quiz,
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
    schema: autoQuizSchema,
    system:
      'You are a strict technical assessment author for Tool School. Generate exactly 5 high-signal multiple-choice questions grounded exclusively in the provided chapter content. Every question must have 4 plausible technical options, a single correctOptionIndex (0-3), a concise explanation referencing the chapter, and a citationHeading taken from the chapter.',
    prompt: `Course: ${params.courseTitle}\nChapter: ${params.chapterTitle}\n\nCHAPTER CONTENT:\n${params.chapterContent.slice(0, 18000)}`
  });

  const promptTokens = usage.promptTokens || 0;
  const completionTokens = usage.completionTokens || 0;

  return {
    quiz: object,
    model: params.model,
    promptTokens,
    completionTokens,
    costUsd: estimateTokenCostUsd(params.model, promptTokens, completionTokens)
  };
}