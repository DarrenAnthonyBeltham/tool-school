import { aiUsageLogs, chatMessages, chatThreads } from '@tool-school/db';
import {
  AppError,
  type AiChatMessage,
  type AiStudyMode,
  type ChatMessageFeedbackInput,
  type ChatMessageRecord,
  type ChatPageContext,
  type ChatSourceCitation,
  type ChatThreadSummary,
  type ListChatThreadsQuery,
  type PlanTier,
  type RetrievedChunkCitation,
  type UpdateChatThreadInput
} from '@tool-school/shared';
import { and, asc, desc, eq, lt, sql } from 'drizzle-orm';
import { db } from './db';

export interface TierChatLimits {
  maxContextMessages: number;
  maxOutputTokens: number;
  retentionDays: number | null;
}

export interface AssistantToolStep {
  toolCalls?: Array<{
    toolCallId: string;
    toolName: string;
    args: unknown;
  }>;
  toolResults?: Array<{
    toolCallId: string;
    toolName: string;
    result: unknown;
  }>;
}

export function getTierChatLimits(planTier: PlanTier): TierChatLimits {
  switch (planTier) {
    case 'MAX':
      return {
        maxContextMessages: 24,
        maxOutputTokens: 2560,
        retentionDays: null
      };
    case 'PRO':
      return {
        maxContextMessages: 16,
        maxOutputTokens: 1536,
        retentionDays: null
      };
    default:
      return {
        maxContextMessages: 8,
        maxOutputTokens: 800,
        retentionDays: 14
      };
  }
}

export function deriveInitialThreadTitle(prompt: string): string {
  const normalized = prompt.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return 'New Conversation';
  }
  if (normalized.length <= 72) {
    return normalized;
  }
  return `${normalized.slice(0, 69).trimEnd()}...`;
}

export function sliceMessagesForContextWindow(
  messages: AiChatMessage[],
  planTier: PlanTier
): AiChatMessage[] {
  const { maxContextMessages } = getTierChatLimits(planTier);
  return messages.slice(-maxContextMessages);
}

export interface AssistantGroundingMetadata {
  allGrounded: boolean;
  citedChapterPositions: number[];
  ungroundedChapterPositions: number[];
}

export interface PersistedMessageTailItem {
  id: string;
  role: string;
  plainText: string;
}

export interface RegenerateResolution {
  isRegenerate: boolean;
  reuseUserMessageId: string | null;
  supersededAssistantMessageId: string | null;
  messageCountDelta: number;
}

export function resolveRegenerateAction(
  recentDesc: readonly PersistedMessageTailItem[],
  incomingUserMessageText: string
): RegenerateResolution {
  const normalizedIncoming = incomingUserMessageText.trim();
  const latest = recentDesc[0];
  const previous = recentDesc[1];

  if (
    latest?.role === 'assistant' &&
    previous?.role === 'user' &&
    previous.plainText.trim() === normalizedIncoming
  ) {
    return {
      isRegenerate: true,
      reuseUserMessageId: previous.id,
      supersededAssistantMessageId: latest.id,
      messageCountDelta: 0
    };
  }

  if (latest?.role === 'user' && latest.plainText.trim() === normalizedIncoming) {
    return {
      isRegenerate: true,
      reuseUserMessageId: latest.id,
      supersededAssistantMessageId: null,
      messageCountDelta: 1
    };
  }

  return {
    isRegenerate: false,
    reuseUserMessageId: null,
    supersededAssistantMessageId: null,
    messageCountDelta: 2
  };
}

export function buildAssistantMessageParts(params: {
  text: string;
  steps?: readonly AssistantToolStep[];
  sources?: readonly ChatSourceCitation[];
  grounding?: AssistantGroundingMetadata;
}): unknown[] {
  const parts: unknown[] = [];

  for (const step of params.steps ?? []) {
    const resultsByCallId = new Map(
      (step.toolResults ?? []).map((item) => [item.toolCallId, item.result])
    );

    for (const call of step.toolCalls ?? []) {
      const hasResult = resultsByCallId.has(call.toolCallId);
      parts.push({
        type: 'tool-invocation',
        toolInvocation: hasResult
          ? {
              state: 'result',
              toolCallId: call.toolCallId,
              toolName: call.toolName,
              args: call.args,
              result: resultsByCallId.get(call.toolCallId)
            }
          : {
              state: 'call',
              toolCallId: call.toolCallId,
              toolName: call.toolName,
              args: call.args
            }
      });
    }
  }

  if (params.text.length > 0) {
    parts.push({
      type: 'text',
      text: params.text
    });
  }

  if (params.sources && params.sources.length > 0) {
    parts.push({
      type: 'sources',
      sources: [...params.sources]
    });
  }

  if (params.grounding) {
    parts.push({
      type: 'grounding',
      allGrounded: params.grounding.allGrounded,
      citedChapterPositions: params.grounding.citedChapterPositions,
      ungroundedChapterPositions: params.grounding.ungroundedChapterPositions
    });
  }

  return parts;
}

export function buildSourceCitations(
  courseSlug: string,
  chunks: readonly RetrievedChunkCitation[]
): ChatSourceCitation[] {
  return chunks.map((chunk, index) => {
    const anchorSlug = chunk.anchorSlug ?? null;
    const basePath = `/learn/${courseSlug}/${chunk.chapterSlug}`;
    return {
      index: index + 1,
      chunkId: chunk.chunkId,
      chapterId: chunk.chapterId,
      chapterPosition: chunk.chapterPosition,
      chapterSlug: chunk.chapterSlug,
      chapterTitle: chunk.chapterTitle,
      heading: chunk.heading,
      anchorSlug,
      url: anchorSlug ? `${basePath}#${anchorSlug}` : basePath
    };
  });
}

export function serializeThread(
  row: typeof chatThreads.$inferSelect
): ChatThreadSummary {
  return {
    id: row.id,
    courseId: row.courseId,
    chapterId: row.chapterId,
    studyMode: row.studyMode,
    title: row.title,
    messageCount: row.messageCount,
    isArchived: row.isArchived,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

export function serializeMessage(
  row: typeof chatMessages.$inferSelect
): ChatMessageRecord {
  return {
    id: row.id,
    threadId: row.threadId,
    role: row.role,
    parts: row.parts,
    plainText: row.plainText,
    pageContext: row.pageContext ?? null,
    modelId: row.modelId,
    feedbackRating: row.feedbackRating,
    feedbackReason: row.feedbackReason,
    createdAt: row.createdAt.toISOString()
  };
}

export async function resolveOrCreateChatThread(params: {
  userId: string;
  courseId: string;
  chapterId: string | null;
  studyMode: AiStudyMode;
  threadId?: string;
  initialPrompt: string;
}): Promise<typeof chatThreads.$inferSelect> {
  if (params.threadId) {
    const existingRows = await db
      .select()
      .from(chatThreads)
      .where(
        and(eq(chatThreads.id, params.threadId), eq(chatThreads.userId, params.userId))
      )
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new AppError('NOT_FOUND', 404, 'Chat thread not found');
    }
    if (existing.courseId && existing.courseId !== params.courseId) {
      throw new AppError('FORBIDDEN', 403, 'Chat thread belongs to a different course');
    }
    return existing;
  }

  const inserted = await db
    .insert(chatThreads)
    .values({
      userId: params.userId,
      courseId: params.courseId,
      chapterId: params.chapterId,
      studyMode: params.studyMode,
      title: deriveInitialThreadTitle(params.initialPrompt)
    })
    .returning();

  const created = inserted[0];
  if (!created) {
    throw new AppError('INTERNAL_ERROR', 500, 'Failed to create chat thread');
  }

  return created;
}

export async function persistChatExchange(params: {
  threadId: string;
  userId: string;
  courseId: string;
  chapterId: string | null;
  studyMode: AiStudyMode;
  planTier: PlanTier;
  userMessageText: string;
  pageContext: ChatPageContext | null;
  assistantMessageId?: string;
  assistantText: string;
  assistantParts: unknown[];
  modelId: string;
  openRouterGenerationId?: string | null;
  promptTokens: number;
  completionTokens: number;
  costUsd: string;
  latencyMs: number;
}): Promise<{ userMessageId: string; assistantMessageId: string }> {
  const now = new Date();

  return db.transaction(async (tx) => {
    const recentDesc = await tx
      .select({
        id: chatMessages.id,
        role: chatMessages.role,
        plainText: chatMessages.plainText
      })
      .from(chatMessages)
      .where(eq(chatMessages.threadId, params.threadId))
      .orderBy(desc(chatMessages.createdAt))
      .limit(2);

    const regenerate = resolveRegenerateAction(recentDesc, params.userMessageText);

    let userMessageId: string;
    if (regenerate.isRegenerate && regenerate.reuseUserMessageId) {
      userMessageId = regenerate.reuseUserMessageId;
      if (regenerate.supersededAssistantMessageId) {
        // ai_usage_logs.message_id uses ON DELETE SET NULL, preserving historical billing logs safely.
        await tx
          .delete(chatMessages)
          .where(
            and(
              eq(chatMessages.id, regenerate.supersededAssistantMessageId),
              eq(chatMessages.threadId, params.threadId)
            )
          );
      }
    } else {
      const insertedUser = await tx
        .insert(chatMessages)
        .values({
          threadId: params.threadId,
          role: 'user',
          parts: [{ type: 'text', text: params.userMessageText }],
          plainText: params.userMessageText,
          pageContext: params.pageContext,
          createdAt: now
        })
        .returning({ id: chatMessages.id });

      const userRow = insertedUser[0];
      if (!userRow) {
        throw new AppError('INTERNAL_ERROR', 500, 'Failed to persist user chat message');
      }
      userMessageId = userRow.id;
    }

    const assistantCreatedAt = new Date(now.getTime() + 1);
    const insertedAssistant = await tx
      .insert(chatMessages)
      .values({
        ...(params.assistantMessageId ? { id: params.assistantMessageId } : {}),
        threadId: params.threadId,
        role: 'assistant',
        parts: params.assistantParts,
        plainText: params.assistantText,
        pageContext: params.pageContext,
        modelId: params.modelId,
        promptTokens: params.promptTokens,
        completionTokens: params.completionTokens,
        costUsd: params.costUsd,
        createdAt: assistantCreatedAt
      })
      .returning({ id: chatMessages.id });

    const assistantRow = insertedAssistant[0];
    if (!assistantRow) {
      throw new AppError('INTERNAL_ERROR', 500, 'Failed to persist assistant chat message');
    }

    await tx
      .update(chatThreads)
      .set({
        ...(regenerate.messageCountDelta !== 0
          ? {
              messageCount: sql`${chatThreads.messageCount} + ${regenerate.messageCountDelta}`
            }
          : {}),
        studyMode: params.studyMode,
        ...(params.chapterId ? { chapterId: params.chapterId } : {}),
        updatedAt: assistantCreatedAt
      })
      .where(
        and(eq(chatThreads.id, params.threadId), eq(chatThreads.userId, params.userId))
      );

    await tx.insert(aiUsageLogs).values({
      userId: params.userId,
      courseId: params.courseId,
      chapterId: params.chapterId,
      threadId: params.threadId,
      messageId: assistantRow.id,
      tier: params.planTier,
      actionType: 'TUTOR_CHAT',
      model: params.modelId,
      openRouterGenerationId: params.openRouterGenerationId ?? null,
      promptTokens: params.promptTokens,
      completionTokens: params.completionTokens,
      costUsd: params.costUsd,
      latencyMs: Math.max(0, Math.round(params.latencyMs))
    });

    return {
      userMessageId,
      assistantMessageId: assistantRow.id
    };
  });
}

export async function listUserChatThreads(
  userId: string,
  query: ListChatThreadsQuery
): Promise<{
  threads: ChatThreadSummary[];
  pagination: {
    limit: number;
    hasMore: boolean;
    nextCursor: string | null;
  };
}> {
  const conditions = [eq(chatThreads.userId, userId)];

  if (query.courseId) {
    conditions.push(eq(chatThreads.courseId, query.courseId));
  }
  if (query.chapterId) {
    conditions.push(eq(chatThreads.chapterId, query.chapterId));
  }
  if (!query.includeArchived) {
    conditions.push(eq(chatThreads.isArchived, false));
  }
  if (query.cursor) {
    conditions.push(lt(chatThreads.updatedAt, new Date(query.cursor)));
  }

  const rows = await db
    .select()
    .from(chatThreads)
    .where(and(...conditions))
    .orderBy(desc(chatThreads.updatedAt))
    .limit(query.limit + 1);

  const hasMore = rows.length > query.limit;
  const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
  const lastRow = pageRows[pageRows.length - 1];

  return {
    threads: pageRows.map(serializeThread),
    pagination: {
      limit: query.limit,
      hasMore,
      nextCursor: hasMore && lastRow ? lastRow.updatedAt.toISOString() : null
    }
  };
}

export async function getUserChatThreadWithMessages(params: {
  userId: string;
  threadId: string;
  limit?: number;
}): Promise<{
  thread: ChatThreadSummary;
  messages: ChatMessageRecord[];
}> {
  const threadRows = await db
    .select()
    .from(chatThreads)
    .where(
      and(eq(chatThreads.id, params.threadId), eq(chatThreads.userId, params.userId))
    )
    .limit(1);

  const threadRow = threadRows[0];
  if (!threadRow) {
    throw new AppError('NOT_FOUND', 404, 'Chat thread not found');
  }

  const cappedLimit = Math.min(Math.max(params.limit ?? 100, 1), 200);
  const messageRows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.threadId, threadRow.id))
    .orderBy(asc(chatMessages.createdAt))
    .limit(cappedLimit);

  return {
    thread: serializeThread(threadRow),
    messages: messageRows.map(serializeMessage)
  };
}

export async function updateUserChatThread(params: {
  userId: string;
  threadId: string;
  input: UpdateChatThreadInput;
}): Promise<{ thread: ChatThreadSummary }> {
  const updatedRows = await db
    .update(chatThreads)
    .set({
      ...(params.input.title !== undefined ? { title: params.input.title } : {}),
      ...(params.input.isArchived !== undefined
        ? { isArchived: params.input.isArchived }
        : {}),
      updatedAt: new Date()
    })
    .where(
      and(eq(chatThreads.id, params.threadId), eq(chatThreads.userId, params.userId))
    )
    .returning();

  const updated = updatedRows[0];
  if (!updated) {
    throw new AppError('NOT_FOUND', 404, 'Chat thread not found');
  }

  return {
    thread: serializeThread(updated)
  };
}

export async function deleteUserChatThread(params: {
  userId: string;
  threadId: string;
}): Promise<{ deletedThreadId: string }> {
  const deletedRows = await db
    .delete(chatThreads)
    .where(
      and(eq(chatThreads.id, params.threadId), eq(chatThreads.userId, params.userId))
    )
    .returning({ id: chatThreads.id });

  if (!deletedRows[0]) {
    throw new AppError('NOT_FOUND', 404, 'Chat thread not found');
  }

  return {
    deletedThreadId: params.threadId
  };
}

export async function submitChatMessageFeedback(params: {
  userId: string;
  messageId: string;
  input: ChatMessageFeedbackInput;
}): Promise<{
  messageId: string;
  feedbackRating: ChatMessageFeedbackInput['rating'];
  feedbackReason: string | null;
}> {
  const rows = await db
    .select({
      id: chatMessages.id,
      role: chatMessages.role
    })
    .from(chatMessages)
    .innerJoin(chatThreads, eq(chatMessages.threadId, chatThreads.id))
    .where(
      and(eq(chatMessages.id, params.messageId), eq(chatThreads.userId, params.userId))
    )
    .limit(1);

  const row = rows[0];
  if (!row) {
    throw new AppError('NOT_FOUND', 404, 'Chat message not found');
  }
  if (row.role !== 'assistant') {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Feedback can only be submitted on assistant messages'
    );
  }

  const normalizedReason = params.input.reason?.trim() || null;

  await db
    .update(chatMessages)
    .set({
      feedbackRating: params.input.rating,
      feedbackReason: normalizedReason
    })
    .where(eq(chatMessages.id, params.messageId));

  return {
    messageId: params.messageId,
    feedbackRating: params.input.rating,
    feedbackReason: normalizedReason
  };
}
