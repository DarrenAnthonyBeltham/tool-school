import { createOpenRouterClient, hasRealOpenRouterKey } from '@tool-school/ai';
import { aiUsageLogs, chatMessages, chatThreads } from '@tool-school/db';
import { generateText } from 'ai';
import { Worker, type Job } from 'bullmq';
import { and, asc, desc, eq, gte, sql } from 'drizzle-orm';
import { env } from '../env';
import { db } from './db';
import { fetchWithTimeoutAndRetry } from './http-client';
import { rootLogger } from './logger';
import {
  bullMqConnection,
  CHAT_POSTPROCESS_QUEUE_NAME,
  type ChatPostprocessJobData
} from './queue';
import { AI_CIRCUIT_BREAKER_KEY, redis } from './redis';
import { captureApiException } from './sentry';

const postprocessLogger = rootLogger.child({ process: 'chat-postprocess-worker' });

export function shouldGenerateThreadTitle(params: {
  messageCount: number;
  currentTitle: string;
}): boolean {
  return params.messageCount === 2 || params.currentTitle === 'New Conversation';
}

export function shouldUpdateRollingSummary(params: {
  messageCount: number;
  hasExistingSummary: boolean;
}): boolean {
  return (
    params.messageCount >= 16 &&
    (!params.hasExistingSummary || params.messageCount % 8 === 0)
  );
}

export function cleanGeneratedTitle(raw: string): string {
  const cleaned = raw
    .replace(/["'`]/g, '')
    .trim()
    .replace(/^#+\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) {
    return 'Study Conversation';
  }
  if (cleaned.length <= 80) {
    return cleaned;
  }
  return `${cleaned.slice(0, 77).trimEnd()}...`;
}

export function buildDeterministicRollingSummary(
  messages: ReadonlyArray<{ role: string; plainText: string }>,
  previousSummary: string | null
): string {
  const highlights = messages
    .slice(-8)
    .map((message) => {
      const label = message.role === 'user' ? 'Learner' : 'Tutor';
      const snippet = message.plainText.replace(/\s+/g, ' ').trim().slice(0, 120);
      return `- ${label}: ${snippet}`;
    })
    .join('\n');

  const combined = previousSummary?.trim()
    ? `${previousSummary.trim().slice(0, 400)}\n${highlights}`
    : highlights;
  return combined.slice(0, 1200);
}

async function fetchOpenRouterGenerationCost(generationId: string): Promise<{
  totalCostUsd: number;
  promptTokens?: number;
  completionTokens?: number;
} | null> {
  const response = await fetchWithTimeoutAndRetry(
    `https://openrouter.ai/api/v1/generation?id=${encodeURIComponent(generationId)}`,
    {
      headers: {
        Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
        Accept: 'application/json'
      },
      timeoutMs: 10_000,
      maxRetries: 2
    }
  );
  if (!response.ok) {
    return null;
  }
  const json = (await response.json()) as {
    data?: {
      total_cost?: number;
      tokens_prompt?: number;
      tokens_completion?: number;
    };
  };
  const totalCost = json.data?.total_cost;
  if (typeof totalCost !== 'number' || !Number.isFinite(totalCost) || totalCost < 0) {
    return null;
  }
  return {
    totalCostUsd: totalCost,
    promptTokens:
      typeof json.data?.tokens_prompt === 'number'
        ? json.data.tokens_prompt
        : undefined,
    completionTokens:
      typeof json.data?.tokens_completion === 'number'
        ? json.data.tokens_completion
        : undefined
  };
}

export async function processChatPostprocessPayload(
  data: ChatPostprocessJobData
): Promise<{ titled: boolean; summarized: boolean; costReconciled: boolean }> {
  const threadRows = await db
    .select()
    .from(chatThreads)
    .where(and(eq(chatThreads.id, data.threadId), eq(chatThreads.userId, data.userId)))
    .limit(1);

  const thread = threadRows[0];
  if (!thread) {
    return { titled: false, summarized: false, costReconciled: false };
  }

  const liveOpenRouter = hasRealOpenRouterKey(env.OPENROUTER_API_KEY);
  const utilityModel =
    env.OPENROUTER_TITLE_MODEL || env.OPENROUTER_QUIZ_MODEL || env.OPENROUTER_CHAT_MODEL;
  let titled = false;
  let summarized = false;
  let costReconciled = false;

  if (
    shouldGenerateThreadTitle({
      messageCount: thread.messageCount,
      currentTitle: thread.title
    })
  ) {
    const initialMessages = await db
      .select({ role: chatMessages.role, plainText: chatMessages.plainText })
      .from(chatMessages)
      .where(eq(chatMessages.threadId, thread.id))
      .orderBy(asc(chatMessages.createdAt))
      .limit(2);

    if (initialMessages.length > 0) {
      let nextTitle = '';
      if (liveOpenRouter) {
        const openrouter = createOpenRouterClient({
          apiKey: env.OPENROUTER_API_KEY,
          appUrl: env.NEXT_PUBLIC_APP_URL
        });
        const transcript = initialMessages
          .map((item) => `${item.role.toUpperCase()}: ${item.plainText.slice(0, 400)}`)
          .join('\n');
        const generated = await generateText({
          model: openrouter(utilityModel),
          maxTokens: 32,
          system:
            'Generate a concise 4 to 6 word title summarizing the developer study question. Output only the title text without quotes or punctuation.',
          prompt: transcript
        });
        nextTitle = cleanGeneratedTitle(generated.text);
      } else {
        const firstUser =
          initialMessages.find((item) => item.role === 'user') ?? initialMessages[0];
        nextTitle = cleanGeneratedTitle(firstUser?.plainText ?? 'Study Conversation');
      }

      await db
        .update(chatThreads)
        .set({ title: nextTitle, updatedAt: new Date() })
        .where(
          and(eq(chatThreads.id, thread.id), eq(chatThreads.userId, data.userId))
        );
      titled = true;
    }
  }

  if (
    shouldUpdateRollingSummary({
      messageCount: thread.messageCount,
      hasExistingSummary: Boolean(thread.rollingSummary?.trim())
    })
  ) {
    const recentDesc = await db
      .select({ role: chatMessages.role, plainText: chatMessages.plainText })
      .from(chatMessages)
      .where(eq(chatMessages.threadId, thread.id))
      .orderBy(desc(chatMessages.createdAt))
      .limit(16);

    const chronological = [...recentDesc].reverse();
    if (chronological.length > 0) {
      let nextSummary = '';
      if (liveOpenRouter) {
        const openrouter = createOpenRouterClient({
          apiKey: env.OPENROUTER_API_KEY,
          appUrl: env.NEXT_PUBLIC_APP_URL
        });
        const transcript = chronological
          .map((item) => `${item.role.toUpperCase()}: ${item.plainText.slice(0, 500)}`)
          .join('\n');
        const generated = await generateText({
          model: openrouter(utilityModel),
          maxTokens: 320,
          system:
            'Maintain a concise rolling summary of a technical tutoring session. Capture key concepts covered, learner misconceptions, and open questions in under 150 words.',
          prompt: `${thread.rollingSummary ? `PREVIOUS SUMMARY:\n${thread.rollingSummary}\n\n` : ''}RECENT MESSAGES:\n${transcript}`
        });
        nextSummary = generated.text.trim().slice(0, 1200);
      } else {
        nextSummary = buildDeterministicRollingSummary(
          chronological,
          thread.rollingSummary
        );
      }

      if (nextSummary.length > 0) {
        await db
          .update(chatThreads)
          .set({ rollingSummary: nextSummary, updatedAt: new Date() })
          .where(
            and(eq(chatThreads.id, thread.id), eq(chatThreads.userId, data.userId))
          );
        summarized = true;
      }
    }
  }

  if (data.openRouterGenerationId && liveOpenRouter) {
    const costResult = await fetchOpenRouterGenerationCost(data.openRouterGenerationId);
    if (costResult) {
      const formattedCost = costResult.totalCostUsd.toFixed(6);
      await Promise.all([
        db
          .update(aiUsageLogs)
          .set({
            costUsd: formattedCost,
            ...(costResult.promptTokens !== undefined
              ? { promptTokens: costResult.promptTokens }
              : {}),
            ...(costResult.completionTokens !== undefined
              ? { completionTokens: costResult.completionTokens }
              : {})
          })
          .where(eq(aiUsageLogs.messageId, data.messageId)),
        db
          .update(chatMessages)
          .set({
            costUsd: formattedCost,
            ...(costResult.promptTokens !== undefined
              ? { promptTokens: costResult.promptTokens }
              : {}),
            ...(costResult.completionTokens !== undefined
              ? { completionTokens: costResult.completionTokens }
              : {})
          })
          .where(eq(chatMessages.id, data.messageId))
      ]);
      costReconciled = true;
    }
  }

  if (env.AI_CIRCUIT_BREAKER_MONTHLY_USD_CAP) {
    const now = new Date();
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0)
    );
    const spendRows = await db
      .select({
        totalUsd: sql<string>`coalesce(sum(${aiUsageLogs.costUsd}), 0)::text`
      })
      .from(aiUsageLogs)
      .where(gte(aiUsageLogs.createdAt, monthStart));

    const totalUsd = Number(spendRows[0]?.totalUsd ?? '0');
    if (Number.isFinite(totalUsd) && totalUsd >= env.AI_CIRCUIT_BREAKER_MONTHLY_USD_CAP) {
      postprocessLogger.error(
        { totalUsd, capUsd: env.AI_CIRCUIT_BREAKER_MONTHLY_USD_CAP },
        'ai_monthly_spend_cap_exceeded_tripping_circuit_breaker'
      );
      try {
        await redis.set(AI_CIRCUIT_BREAKER_KEY, '1');
      } catch {
        void 0;
      }
    }
  }

  return { titled, summarized, costReconciled };
}

export function createChatPostprocessWorker(): Worker<ChatPostprocessJobData> {
  const worker = new Worker<ChatPostprocessJobData>(
    CHAT_POSTPROCESS_QUEUE_NAME,
    async (job: Job<ChatPostprocessJobData>) => {
      const startedAt = Date.now();
      const outcome = await processChatPostprocessPayload(job.data);
      postprocessLogger.info(
        {
          jobId: job.id,
          threadId: job.data.threadId,
          messageId: job.data.messageId,
          ...outcome,
          durationMs: Date.now() - startedAt
        },
        'chat_postprocess_job_completed'
      );
    },
    {
      connection: bullMqConnection,
      concurrency: 10
    }
  );

  worker.on('failed', (job, error) => {
    postprocessLogger.error(
      {
        jobId: job?.id,
        threadId: job?.data.threadId,
        messageId: job?.data.messageId,
        attemptsMade: job?.attemptsMade,
        err: error
      },
      'chat_postprocess_job_failed'
    );
    captureApiException(error, {
      jobId: job?.id,
      threadId: job?.data.threadId,
      messageId: job?.data.messageId
    });
  });

  worker.on('ready', () => {
    postprocessLogger.info(
      { queue: CHAT_POSTPROCESS_QUEUE_NAME },
      'chat_postprocess_worker_ready'
    );
  });

  return worker;
}
