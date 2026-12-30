import { createHash, randomUUID } from 'node:crypto';
import {
  AI_TUNING,
  buildContextualRetrievalQuery,
  buildCourseTutorSystemPrompt,
  createCourseTutorTools,
  createOpenRouterChatModel,
  estimateTokenCostUsd,
  generateChapterAutoQuiz,
  generateChapterSummary,
  generateSingleEmbedding,
  hasRealOpenRouterKey,
  queryChapterOutline,
  queryStudentProgress,
  retrieveCourseScopedChunks,
  verifyResponseCitations
} from '@tool-school/ai';
import { aiUsageLogs, chapters, courses } from '@tool-school/db';
import {
  aiTutorRequestSchema,
  AppError,
  autoQuizRequestSchema,
  canExportStudyNotes,
  canUseChapterSummary,
  canUseQuizDifficulty,
  canUseStudyMode,
  chapterSummaryRequestSchema,
  chatMessageFeedbackSchema,
  listChatThreadsQuerySchema,
  updateChatThreadSchema,
  type AiStudyMode,
  type ChatQuizStatus,
  type RetrievedChunkCitation
} from '@tool-school/shared';
import { createDataStreamResponse, streamText, type JSONValue } from 'ai';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import {
  buildAssistantMessageParts,
  buildSourceCitations,
  deleteUserChatThread,
  getTierChatLimits,
  getUserChatThreadWithMessages,
  listUserChatThreads,
  persistChatExchange,
  resolveOrCreateChatThread,
  sliceMessagesForContextWindow,
  submitChatMessageFeedback,
  updateUserChatThread
} from '../lib/chat-service';
import { db } from '../lib/db';
import { hasActiveEnrollmentCached } from '../lib/enrollment-cache';
import { getApiPlanDefinition } from '../lib/plans';
import { enqueueChatPostprocessJob } from '../lib/queue';
import {
  checkAiRateLimit,
  getFreshUserPlanTier,
  refundMonthlyAiQuota,
  refundMonthlyQuizQuota,
  reserveMonthlyAiQuota,
  reserveMonthlyQuizQuota
} from '../lib/rate-limit';
import {
  getCourseRagCacheVersion,
  getRagQueryCacheKey,
  isAiCircuitBreakerEnabled,
  redis
} from '../lib/redis';
import { parseJsonBody, parseQueryParams, parseUuidParam } from '../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../middleware/auth';
import type { AppBindings } from '../types';

export const aiRoutes = new Hono<AppBindings>();

aiRoutes.use('*', requireAuth);

async function assertCourseAiAccess(params: {
  userId: string;
  userRole: string;
  courseId: string;
}) {
  const courseRows = await db
    .select({
      id: courses.id,
      creatorId: courses.creatorId,
      title: courses.title,
      slug: courses.slug
    })
    .from(courses)
    .where(eq(courses.id, params.courseId))
    .limit(1);

  const course = courseRows[0];
  if (!course) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const isPrivileged =
    params.userRole === 'ADMIN' || course.creatorId === params.userId;

  if (!isPrivileged) {
    const enrolled = await hasActiveEnrollmentCached(params.userId, course.id);
    if (!enrolled) {
      throw new AppError(
        'FORBIDDEN',
        403,
        'An active course enrollment is required to use the AI Tutor'
      );
    }
  }

  return course;
}

async function buildDeterministicTutorReply(params: {
  userId: string;
  courseId: string;
  courseTitle: string;
  prompt: string;
  studyMode: AiStudyMode;
  chunks: RetrievedChunkCitation[];
  quizStatus?: ChatQuizStatus | null;
}): Promise<string> {
  if (params.quizStatus === 'in_progress') {
    const top = params.chunks[0];
    if (!top) {
      return `I cannot reveal quiz answers while your quiz is in progress. Review the relevant section in **${params.courseTitle}** and ask about the underlying concept so I can guide you.`;
    }
    const citation = `[Chapter ${top.chapterPosition}: ${top.chapterTitle}]`;
    const snippet = top.content
      .replace(/^#{1,3}\s+/gm, '')
      .trim()
      .slice(0, AI_TUNING.tutorFallbackSnippetMaxChars);
    return `Since your quiz is currently in progress, I won't reveal or verify a specific answer option. Consider the underlying concept from ${citation}:\n\n${snippet}\n\nWhat trade-off or behavior described there applies directly to the question you are solving?`;
  }

  const lower = params.prompt.toLowerCase();

  if (/progress|weak|quiz|next chapter|completed|percentage/.test(lower)) {
    const progress = await queryStudentProgress(db, params.userId, params.courseId);
    const lines = [
      `You have completed **${progress.completedCount} of ${progress.totalCount}** chapters (${progress.completionPercent}%) in **${params.courseTitle}**.`
    ];
    if (progress.nextRecommendedChapter) {
      lines.push(
        `Recommended next chapter: [Chapter ${progress.nextRecommendedChapter.position}: ${progress.nextRecommendedChapter.title}].`
      );
    }
    if (progress.weakQuizChapters.length > 0) {
      const weakList = progress.weakQuizChapters
        .map((item) => `[Chapter ${item.position}: ${item.title}] (${item.quizScore}%)`)
        .join(', ');
      lines.push(`Chapters to review based on quiz scores: ${weakList}.`);
    }
    return lines.join('\n\n');
  }

  if (/outline|syllabus|list.*chapters|how many chapters/.test(lower)) {
    const outline = await queryChapterOutline(db, params.courseId);
    const items = outline.outline
      .map((item) => `- [Chapter ${item.position}: ${item.title}] (${item.indexStatus})`)
      .join('\n');
    return `Here is the current outline for **${params.courseTitle}** (${outline.chapterCount} chapters):\n\n${items}`;
  }

  if (params.chunks.length === 0) {
    return `That topic is outside the scope of **${params.courseTitle}**. I can only answer questions grounded in the indexed chapters of this course.`;
  }

  const maxExcerpts =
    params.studyMode === 'INTERVIEW'
      ? AI_TUNING.tutorFallbackExcerptCountInterview
      : AI_TUNING.tutorFallbackExcerptCountDefault;
  const topChunks = params.chunks.slice(0, maxExcerpts);
  const excerpts = topChunks.map((chunk) => {
    const citation = `[Chapter ${chunk.chapterPosition}: ${chunk.chapterTitle}]`;
    const snippet = chunk.content
      .replace(/^#{1,3}\s+/gm, '')
      .trim()
      .slice(0, AI_TUNING.tutorFallbackSnippetMaxChars);
    return `${citation}\n${snippet}`;
  });

  if (params.studyMode === 'ARCHITECT') {
    return `**Architect Trade-Off View** for **${params.courseTitle}**:\n\n${excerpts.join('\n\n')}\n\n**Production Check:** Validate operational bounds, failure recovery paths, and index behavior before deploying this pattern.`;
  }

  if (params.studyMode === 'INTERVIEW') {
    return `**Staff Interview Synthesis** for **${params.courseTitle}**:\n\n${excerpts.join('\n\n')}\n\n**Follow-up Probe:** If traffic grew 10x on this path, which bottleneck from the cited sections would surface first and how would you isolate it?`;
  }

  return `Based on the indexed curriculum of **${params.courseTitle}**:\n\n${excerpts.join('\n\n')}`;
}

aiRoutes.get('/threads', async (c) => {
  const user = getAuthenticatedUser(c);
  const query = parseQueryParams(c, listChatThreadsQuerySchema);
  const result = await listUserChatThreads(user.id, query);
  return c.json(result);
});

aiRoutes.get('/threads/:threadId', async (c) => {
  const user = getAuthenticatedUser(c);
  const threadId = parseUuidParam(c.req.param('threadId'), 'threadId');
  const limitRaw = Number.parseInt(c.req.query('limit') ?? '100', 10);
  const limit = Number.isFinite(limitRaw) ? limitRaw : 100;
  const result = await getUserChatThreadWithMessages({
    userId: user.id,
    threadId,
    limit
  });
  return c.json(result);
});

aiRoutes.patch('/threads/:threadId', async (c) => {
  const user = getAuthenticatedUser(c);
  const threadId = parseUuidParam(c.req.param('threadId'), 'threadId');
  const body = await parseJsonBody(c, updateChatThreadSchema);
  const result = await updateUserChatThread({
    userId: user.id,
    threadId,
    input: body
  });
  return c.json(result);
});

aiRoutes.delete('/threads/:threadId', async (c) => {
  const user = getAuthenticatedUser(c);
  const threadId = parseUuidParam(c.req.param('threadId'), 'threadId');
  const result = await deleteUserChatThread({
    userId: user.id,
    threadId
  });
  return c.json(result);
});

aiRoutes.post('/messages/:messageId/feedback', async (c) => {
  const user = getAuthenticatedUser(c);
  const messageId = parseUuidParam(c.req.param('messageId'), 'messageId');
  const body = await parseJsonBody(c, chatMessageFeedbackSchema);
  const result = await submitChatMessageFeedback({
    userId: user.id,
    messageId,
    input: body
  });
  return c.json(result);
});

aiRoutes.post('/tutor', async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, aiTutorRequestSchema);

  const course = await assertCourseAiAccess({
    userId: user.id,
    userRole: user.role,
    courseId: body.courseId
  });

  const planTier = await getFreshUserPlanTier(user.id);
  const plan = getApiPlanDefinition(planTier);

  if (!canUseStudyMode(planTier, body.studyMode)) {
    const requiredLabel = body.studyMode === 'INTERVIEW' ? 'Staff Max' : 'Builder Pro';
    throw new AppError(
      'FORBIDDEN',
      403,
      `${body.studyMode} study mode requires the ${requiredLabel} plan. Upgrade in /pricing or /billing to unlock it.`,
      { requiredPlan: body.studyMode === 'INTERVIEW' ? 'MAX' : 'PRO', studyMode: body.studyMode }
    );
  }

  if (await isAiCircuitBreakerEnabled()) {
    throw new AppError(
      'SERVICE_UNAVAILABLE',
      503,
      'AI Tutor is temporarily unavailable. Please try again shortly.'
    );
  }

  const lastUserMessage = [...body.messages]
    .reverse()
    .find((message) => message.role === 'user');
  if (!lastUserMessage) {
    throw new AppError('VALIDATION_ERROR', 400, 'At least one user message is required');
  }

  const rateLimit = await checkAiRateLimit(user.id, planTier);
  if (!rateLimit.allowed) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((new Date(rateLimit.resetAtIso).getTime() - Date.now()) / 1000)
    );
    throw new AppError(
      'RATE_LIMITED',
      429,
      `Rate limit exceeded (${rateLimit.limit} requests/minute). Try again after ${rateLimit.resetAtIso}.`,
      { resetAt: rateLimit.resetAtIso, limit: rateLimit.limit, retryAfterSec }
    );
  }

  const effectiveChapterId = body.chapterId ?? body.pageContext?.chapterId ?? null;
  const thread = await resolveOrCreateChatThread({
    userId: user.id,
    courseId: course.id,
    chapterId: effectiveChapterId,
    studyMode: body.studyMode,
    threadId: body.threadId,
    initialPrompt: lastUserMessage.content
  });

  const quota = await reserveMonthlyAiQuota({
    userId: user.id,
    planTier
  });
  if (!quota.allowed) {
    throw new AppError(
      'QUOTA_EXCEEDED',
      429,
      `Monthly AI Tutor quota reached (${quota.used}/${quota.limit}). Resets at ${quota.resetsAtIso}. Upgrade your AI plan in /pricing for higher limits.`,
      {
        used: quota.used,
        limit: quota.limit,
        resetsAt: quota.resetsAtIso
      }
    );
  }

  try {
    const startedAt = Date.now();
    const logger = c.get('logger');
    const liveOpenRouter = hasRealOpenRouterKey(env.OPENROUTER_API_KEY);
    const ragTopK = plan.entitlements.ragTopK;
    const minSimilarity = liveOpenRouter
      ? AI_TUNING.tutorMinSimilarityLive
      : AI_TUNING.tutorMinSimilarityFallback;

    const [activeChapterTitle, ragVersion] = await Promise.all([
      effectiveChapterId
        ? db
            .select({ title: chapters.title })
            .from(chapters)
            .where(
              and(eq(chapters.id, effectiveChapterId), eq(chapters.courseId, course.id))
            )
            .limit(1)
            .then((rows) => rows[0]?.title ?? null)
        : Promise.resolve(null),
      getCourseRagCacheVersion(course.id)
    ]);

    const retrievalQuery =
      buildContextualRetrievalQuery({
        messages: body.messages,
        selectedSnippet: body.pageContext?.selectedSnippet ?? null,
        activeChapterTitle
      }) || lastUserMessage.content.trim();

    const normalizedQuery = retrievalQuery.trim().toLowerCase();
    const queryHash = createHash('sha256')
      .update(`${normalizedQuery}|${ragTopK}|${liveOpenRouter ? 'live' : 'det'}`)
      .digest('hex')
      .slice(0, 24);
    const ragCacheKey = getRagQueryCacheKey(
      course.id,
      effectiveChapterId,
      queryHash,
      ragVersion
    );

    let retrievedChunks: RetrievedChunkCitation[] | null = null;
    try {
      const cached = await redis.get(ragCacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as RetrievedChunkCitation[];
        if (Array.isArray(parsed)) {
          retrievedChunks = parsed;
        }
      }
    } catch {
      retrievedChunks = null;
    }

    if (!retrievedChunks) {
      const queryEmbedding = await generateSingleEmbedding(retrievalQuery, {
        apiKey: env.OPENROUTER_API_KEY,
        model: env.OPENROUTER_EMBEDDING_MODEL,
        appUrl: env.NEXT_PUBLIC_APP_URL
      });

      retrievedChunks = await retrieveCourseScopedChunks({
        db,
        courseId: course.id,
        queryEmbedding,
        queryText: retrievalQuery,
        activeChapterId: effectiveChapterId,
        topK: ragTopK,
        minSimilarity
      });

      try {
        await redis.set(ragCacheKey, JSON.stringify(retrievedChunks), 'EX', 600);
      } catch {
        void 0;
      }
    }
    const sources = buildSourceCitations(course.slug, retrievedChunks);
    const resolvedChapterId =
      effectiveChapterId ?? retrievedChunks[0]?.chapterId ?? null;

    const activeChatModel =
      plan.entitlements.priorityModel && env.OPENROUTER_MAX_CHAT_MODEL
        ? env.OPENROUTER_MAX_CHAT_MODEL
        : env.OPENROUTER_CHAT_MODEL;

    const responseHeaders = {
      'X-RateLimit-Limit': String(rateLimit.limit),
      'X-RateLimit-Remaining': String(rateLimit.remaining),
      'X-RateLimit-Reset': rateLimit.resetAtIso,
      'X-Quota-Remaining': String(quota.remaining),
      'X-Quota-Reset': quota.resetsAtIso,
      'X-Plan-Tier': planTier,
      'X-Rag-TopK': String(ragTopK),
      'X-Thread-Id': thread.id
    };

    if (!liveOpenRouter) {
      const replyText = await buildDeterministicTutorReply({
        userId: user.id,
        courseId: course.id,
        courseTitle: course.title,
        prompt: lastUserMessage.content,
        studyMode: body.studyMode,
        chunks: retrievedChunks,
        quizStatus: body.pageContext?.quizStatus ?? null
      });

      const grounding = verifyResponseCitations(replyText, retrievedChunks);

      const promptTokens =
        Math.ceil(lastUserMessage.content.length / AI_TUNING.charsPerTokenEstimate) +
        retrievedChunks.length * AI_TUNING.tutorFallbackChunkTokenEstimate;
      const completionTokens = Math.max(
        20,
        Math.ceil(replyText.length / AI_TUNING.charsPerTokenEstimate)
      );
      const modelLabel = `${activeChatModel}:fallback`;
      const costUsd = estimateTokenCostUsd(activeChatModel, promptTokens, completionTokens);
      const fallbackAssistantMessageId = randomUUID();

      if (!grounding.allGrounded) {
        logger.warn(
          {
            threadId: thread.id,
            messageId: fallbackAssistantMessageId,
            courseId: course.id,
            citedChapterPositions: grounding.citedChapterPositions,
            ungroundedChapterPositions: grounding.ungroundedChapterPositions
          },
          'tutor_ungrounded_citations_detected'
        );
      }

      const { assistantMessageId } = await persistChatExchange({
        threadId: thread.id,
        userId: user.id,
        courseId: course.id,
        chapterId: resolvedChapterId,
        studyMode: body.studyMode,
        planTier,
        userMessageText: lastUserMessage.content,
        pageContext: body.pageContext ?? null,
        assistantMessageId: fallbackAssistantMessageId,
        assistantText: replyText,
        assistantParts: buildAssistantMessageParts({
          text: replyText,
          sources,
          grounding
        }),
        modelId: modelLabel,
        promptTokens,
        completionTokens,
        costUsd,
        latencyMs: Date.now() - startedAt
      });

      void enqueueChatPostprocessJob({
        threadId: thread.id,
        messageId: assistantMessageId,
        userId: user.id,
        courseId: course.id,
        planTier,
        modelId: modelLabel,
        openRouterGenerationId: null,
        promptTokens,
        completionTokens
      });

      return createDataStreamResponse({
        headers: responseHeaders,
        execute: (dataStream) => {
          dataStream.writeData({
            type: 'thread-meta',
            threadId: thread.id,
            messageId: assistantMessageId,
            remainingMonthlyQuota: quota.remaining,
            planTier
          });
          dataStream.writeData({
            type: 'sources',
            sources: sources as unknown as JSONValue
          });
          for (const piece of replyText.split(/(\s+)/)) {
            if (piece.length > 0) {
              dataStream.write(`0:${JSON.stringify(piece)}\n`);
            }
          }
          dataStream.write(
            `d:${JSON.stringify({
              finishReason: 'stop',
              usage: {
                promptTokens,
                completionTokens
              }
            })}\n`
          );
        }
      });
    }

    const assistantMessageId = randomUUID();
    const contextMessages = sliceMessagesForContextWindow(body.messages, planTier);
    const tierLimits = getTierChatLimits(planTier);
    let streamSettled = false;

    const settleRefundOnce = async () => {
      if (!streamSettled) {
        streamSettled = true;
        await refundMonthlyAiQuota(user.id);
      }
    };

    return createDataStreamResponse({
      headers: responseHeaders,
      onError: () => 'Failed to stream AI Tutor response.',
      execute: (dataStream) => {
        dataStream.writeData({
          type: 'thread-meta',
          threadId: thread.id,
          messageId: assistantMessageId,
          remainingMonthlyQuota: quota.remaining,
          planTier
        });
        dataStream.writeData({
          type: 'sources',
          sources: sources as unknown as JSONValue
        });

        const result = streamText({
          model: createOpenRouterChatModel({
            apiKey: env.OPENROUTER_API_KEY,
            primaryModel: activeChatModel,
            fallbackModel: env.OPENROUTER_FALLBACK_CHAT_MODEL,
            userId: user.id,
            appUrl: env.NEXT_PUBLIC_APP_URL
          }),
          system: buildCourseTutorSystemPrompt({
            courseTitle: course.title,
            chunks: retrievedChunks,
            studyMode: body.studyMode,
            selectedSnippet: body.pageContext?.selectedSnippet ?? null,
            rollingSummary: thread.rollingSummary ?? null,
            quizStatus: body.pageContext?.quizStatus ?? null,
            activeQuestionHeading: body.pageContext?.activeQuestionHeading ?? null
          }),
          messages: contextMessages.map((message) => ({
            role: message.role,
            content: message.content
          })),
          tools: createCourseTutorTools({
            db,
            userId: user.id,
            courseId: course.id,
            planTier,
            studyMode: body.studyMode,
            activeChapterId: effectiveChapterId,
            quizStatus: body.pageContext?.quizStatus ?? null,
            activeQuestionHeading: body.pageContext?.activeQuestionHeading ?? null,
            moduleId: body.pageContext?.moduleId ?? null,
            allowed3dNodeIds: body.pageContext?.visibleNodeIds,
            embeddingConfig: {
              apiKey: env.OPENROUTER_API_KEY,
              model: env.OPENROUTER_EMBEDDING_MODEL,
              appUrl: env.NEXT_PUBLIC_APP_URL
            },
            chatModelConfig: {
              apiKey: env.OPENROUTER_API_KEY,
              model: activeChatModel,
              appUrl: env.NEXT_PUBLIC_APP_URL
            },
            ragTopK,
            minSimilarity,
            onEmitStreamEvent: (event) => {
              dataStream.writeData(event as unknown as JSONValue);
            }
          }),
          maxTokens: tierLimits.maxOutputTokens,
          maxSteps:
            planTier === 'MAX'
              ? AI_TUNING.tutorMaxStepsMaxTier
              : AI_TUNING.tutorMaxStepsStandard,
          abortSignal: AbortSignal.any([
            c.req.raw.signal,
            AbortSignal.timeout(90_000)
          ]),
          onError: async () => {
            await settleRefundOnce();
          },
          onFinish: async ({ text, steps, usage, response }) => {
            streamSettled = true;
            if (!text && (!steps || steps.length === 0)) {
              await refundMonthlyAiQuota(user.id);
              return;
            }
            const promptTokens = usage.promptTokens || 0;
            const completionTokens = usage.completionTokens || 0;
            const resolvedModel = response?.modelId ?? activeChatModel;
            const costUsd = estimateTokenCostUsd(
              resolvedModel,
              promptTokens,
              completionTokens
            );
            const grounding = verifyResponseCitations(text, retrievedChunks);

            if (!grounding.allGrounded) {
              logger.warn(
                {
                  threadId: thread.id,
                  messageId: assistantMessageId,
                  courseId: course.id,
                  citedChapterPositions: grounding.citedChapterPositions,
                  ungroundedChapterPositions: grounding.ungroundedChapterPositions
                },
                'tutor_ungrounded_citations_detected'
              );
            }

            try {
              await persistChatExchange({
                threadId: thread.id,
                userId: user.id,
                courseId: course.id,
                chapterId: resolvedChapterId,
                studyMode: body.studyMode,
                planTier,
                userMessageText: lastUserMessage.content,
                pageContext: body.pageContext ?? null,
                assistantMessageId,
                assistantText: text,
                assistantParts: buildAssistantMessageParts({
                  text,
                  steps,
                  sources,
                  grounding
                }),
                modelId: resolvedModel,
                openRouterGenerationId: response?.id ?? null,
                promptTokens,
                completionTokens,
                costUsd,
                latencyMs: Date.now() - startedAt
              });

              void enqueueChatPostprocessJob({
                threadId: thread.id,
                messageId: assistantMessageId,
                userId: user.id,
                courseId: course.id,
                planTier,
                modelId: resolvedModel,
                openRouterGenerationId: response?.id ?? null,
                promptTokens,
                completionTokens
              });
            } catch (err) {
              logger.error(
                { err, threadId: thread.id, userId: user.id },
                'chat_exchange_persistence_failed'
              );
            }
          }
        });

        void result.finishReason.catch(async () => {
          await settleRefundOnce();
        });

        result.mergeIntoDataStream(dataStream);
      }
    });
  } catch (error) {
    await refundMonthlyAiQuota(user.id);
    throw error;
  }
});

aiRoutes.post('/quiz', async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, autoQuizRequestSchema);

  if (await isAiCircuitBreakerEnabled()) {
    throw new AppError(
      'SERVICE_UNAVAILABLE',
      503,
      'AI Auto-Quiz is temporarily paused while platform usage limits are reviewed. Please try again shortly.',
      { circuitBreaker: true }
    );
  }

  const course = await assertCourseAiAccess({
    userId: user.id,
    userRole: user.role,
    courseId: body.courseId
  });

  const planTier = await getFreshUserPlanTier(user.id);

  if (!canUseQuizDifficulty(planTier, body.difficulty)) {
    const requiredLabel = body.difficulty === 'INTERVIEW' ? 'Staff Max' : 'Builder Pro';
    throw new AppError(
      'FORBIDDEN',
      403,
      `${body.difficulty} quiz difficulty requires the ${requiredLabel} plan. Upgrade in /pricing to unlock it.`,
      {
        requiredPlan: body.difficulty === 'INTERVIEW' ? 'MAX' : 'PRO',
        difficulty: body.difficulty
      }
    );
  }

  const chapterRows = await db
    .select({
      id: chapters.id,
      title: chapters.title,
      contentMd: chapters.contentMd
    })
    .from(chapters)
    .where(and(eq(chapters.id, body.chapterId), eq(chapters.courseId, course.id)))
    .limit(1);

  const chapter = chapterRows[0];
  if (!chapter) {
    throw new AppError('NOT_FOUND', 404, 'Chapter not found');
  }

  const rateLimit = await checkAiRateLimit(user.id, planTier);
  if (!rateLimit.allowed) {
    throw new AppError(
      'RATE_LIMITED',
      429,
      `Rate limit exceeded (${rateLimit.limit} requests/minute). Try again after ${rateLimit.resetAtIso}.`,
      { resetAt: rateLimit.resetAtIso, limit: rateLimit.limit }
    );
  }

  const quizQuota = await reserveMonthlyQuizQuota({
    userId: user.id,
    planTier
  });
  if (!quizQuota.allowed) {
    throw new AppError(
      'QUOTA_EXCEEDED',
      429,
      `Monthly Auto-Quiz limit reached (${quizQuota.used}/${quizQuota.limit}). Upgrade to Builder Pro or Staff Max in /pricing for unlimited Auto-Quizzes.`,
      {
        used: quizQuota.used,
        limit: quizQuota.limit,
        resetsAt: quizQuota.resetsAtIso
      }
    );
  }

  try {
    const generated = await generateChapterAutoQuiz({
      apiKey: env.OPENROUTER_API_KEY,
      model: env.OPENROUTER_QUIZ_MODEL,
      appUrl: env.NEXT_PUBLIC_APP_URL,
      courseTitle: course.title,
      chapterTitle: chapter.title,
      chapterContent: chapter.contentMd,
      difficulty: body.difficulty
    });

    await db.insert(aiUsageLogs).values({
      userId: user.id,
      courseId: course.id,
      chapterId: chapter.id,
      actionType: 'AUTO_QUIZ',
      model: generated.model,
      promptTokens: generated.promptTokens,
      completionTokens: generated.completionTokens,
      costUsd: generated.costUsd
    });

    return c.json({
      quiz: generated.quiz,
      difficulty: body.difficulty,
      usage: {
        model: generated.model,
        promptTokens: generated.promptTokens,
        completionTokens: generated.completionTokens,
        costUsd: generated.costUsd
      }
    });
  } catch (error) {
    if (quizQuota.limit !== null) {
      await refundMonthlyQuizQuota(user.id);
    }
    throw error;
  }
});

aiRoutes.post('/summary', async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, chapterSummaryRequestSchema);

  if (await isAiCircuitBreakerEnabled()) {
    throw new AppError(
      'SERVICE_UNAVAILABLE',
      503,
      'Chapter Executive Briefs are temporarily paused while platform usage limits are reviewed. Please try again shortly.',
      { circuitBreaker: true }
    );
  }

  const course = await assertCourseAiAccess({
    userId: user.id,
    userRole: user.role,
    courseId: body.courseId
  });

  const planTier = await getFreshUserPlanTier(user.id);
  if (!canUseChapterSummary(planTier)) {
    throw new AppError(
      'FORBIDDEN',
      403,
      'Chapter Executive Briefs require Builder Pro or Staff Max. Upgrade your plan in /pricing to unlock one-click summaries.',
      { requiredPlan: 'PRO' }
    );
  }

  const rateLimit = await checkAiRateLimit(user.id, planTier);
  if (!rateLimit.allowed) {
    throw new AppError(
      'RATE_LIMITED',
      429,
      `Rate limit exceeded (${rateLimit.limit} requests/minute). Try again after ${rateLimit.resetAtIso}.`,
      { resetAt: rateLimit.resetAtIso, limit: rateLimit.limit }
    );
  }

  const chapterRows = await db
    .select({
      id: chapters.id,
      title: chapters.title,
      contentMd: chapters.contentMd
    })
    .from(chapters)
    .where(and(eq(chapters.id, body.chapterId), eq(chapters.courseId, course.id)))
    .limit(1);

  const chapter = chapterRows[0];
  if (!chapter) {
    throw new AppError('NOT_FOUND', 404, 'Chapter not found');
  }

  const model =
    planTier === 'MAX' && env.OPENROUTER_MAX_CHAT_MODEL
      ? env.OPENROUTER_MAX_CHAT_MODEL
      : env.OPENROUTER_CHAT_MODEL;

  const generated = await generateChapterSummary({
    apiKey: env.OPENROUTER_API_KEY,
    model,
    appUrl: env.NEXT_PUBLIC_APP_URL,
    courseTitle: course.title,
    chapterTitle: chapter.title,
    chapterContent: chapter.contentMd
  });

  await db.insert(aiUsageLogs).values({
    userId: user.id,
    courseId: course.id,
    chapterId: chapter.id,
    actionType: 'CHAPTER_SUMMARY',
    model: generated.model,
    promptTokens: generated.promptTokens,
    completionTokens: generated.completionTokens,
    costUsd: generated.costUsd
  });

  return c.json({
    summary: generated.summary,
    planTier,
    canExport: canExportStudyNotes(planTier),
    usage: {
      model: generated.model,
      promptTokens: generated.promptTokens,
      completionTokens: generated.completionTokens,
      costUsd: generated.costUsd
    }
  });
});
