import {
  buildCourseTutorSystemPrompt,
  createCourseTutorTools,
  createOpenRouterClient,
  estimateTokenCostUsd,
  generateChapterAutoQuiz,
  generateChapterSummary,
  generateSingleEmbedding,
  hasRealOpenRouterKey,
  queryChapterOutline,
  queryStudentProgress,
  retrieveCourseScopedChunks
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
  type AiStudyMode,
  type RetrievedChunkCitation
} from '@tool-school/shared';
import { streamText } from 'ai';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { db } from '../lib/db';
import { hasActiveEnrollmentCached } from '../lib/enrollment-cache';
import { getApiPlanDefinition } from '../lib/plans';
import {
  checkAiRateLimit,
  checkMonthlyAiQuota,
  checkMonthlyQuizQuota,
  getFreshUserPlanTier,
  incrementMonthlyAiQuota
} from '../lib/rate-limit';
import { parseJsonBody } from '../lib/validation';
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
}): Promise<string> {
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

  const maxExcerpts = params.studyMode === 'INTERVIEW' ? 3 : 2;
  const topChunks = params.chunks.slice(0, maxExcerpts);
  const excerpts = topChunks.map((chunk) => {
    const citation = `[Chapter ${chunk.chapterPosition}: ${chunk.chapterTitle}]`;
    const snippet = chunk.content.replace(/^#{1,3}\s+/gm, '').trim().slice(0, 420);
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

function createVercelDataStreamResponse(params: {
  text: string;
  promptTokens: number;
  completionTokens: number;
  headers: Record<string, string>;
}): Response {
  const encoder = new TextEncoder();
  const words = params.text.split(/(\s+)/);

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of words) {
        if (piece.length > 0) {
          controller.enqueue(encoder.encode(`0:${JSON.stringify(piece)}\n`));
        }
      }
      controller.enqueue(
        encoder.encode(
          `d:${JSON.stringify({
            finishReason: 'stop',
            usage: {
              promptTokens: params.promptTokens,
              completionTokens: params.completionTokens
            }
          })}\n`
        )
      );
      controller.close();
    }
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Vercel-AI-Data-Stream': 'v1',
      ...params.headers
    }
  });
}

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

  const rateLimit = await checkAiRateLimit(user.id, planTier);
  if (!rateLimit.allowed) {
    throw new AppError(
      'RATE_LIMITED',
      429,
      `Rate limit exceeded (${rateLimit.limit} requests/minute). Try again after ${rateLimit.resetAtIso}.`,
      { resetAt: rateLimit.resetAtIso, limit: rateLimit.limit }
    );
  }

  const quota = await checkMonthlyAiQuota({
    userId: user.id,
    planTier,
    unlimitedForPro: false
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

  const lastUserMessage = [...body.messages]
    .reverse()
    .find((message) => message.role === 'user');
  if (!lastUserMessage) {
    throw new AppError('VALIDATION_ERROR', 400, 'At least one user message is required');
  }

  const liveOpenRouter = hasRealOpenRouterKey(env.OPENROUTER_API_KEY);
  const queryEmbedding = await generateSingleEmbedding(lastUserMessage.content, {
    apiKey: env.OPENROUTER_API_KEY,
    model: env.OPENROUTER_EMBEDDING_MODEL,
    appUrl: env.NEXT_PUBLIC_APP_URL
  });

  const ragTopK = plan.entitlements.ragTopK;
  const retrievedChunks = await retrieveCourseScopedChunks({
    db,
    courseId: course.id,
    queryEmbedding,
    topK: ragTopK,
    minSimilarity: liveOpenRouter ? 0.25 : 0.14
  });

  const activeChatModel =
    plan.entitlements.priorityModel && env.OPENROUTER_MAX_CHAT_MODEL
      ? env.OPENROUTER_MAX_CHAT_MODEL
      : env.OPENROUTER_CHAT_MODEL;

  const responseHeaders = {
    'X-RateLimit-Limit': String(rateLimit.limit),
    'X-RateLimit-Remaining': String(rateLimit.remaining),
    'X-RateLimit-Reset': rateLimit.resetAtIso,
    'X-Quota-Remaining': String(Math.max(0, quota.remaining - 1)),
    'X-Quota-Reset': quota.resetsAtIso,
    'X-Plan-Tier': planTier,
    'X-Rag-TopK': String(ragTopK)
  };

  if (!liveOpenRouter) {
    const replyText = await buildDeterministicTutorReply({
      userId: user.id,
      courseId: course.id,
      courseTitle: course.title,
      prompt: lastUserMessage.content,
      studyMode: body.studyMode,
      chunks: retrievedChunks
    });

    const promptTokens =
      Math.ceil(lastUserMessage.content.length / 4) + retrievedChunks.length * 140;
    const completionTokens = Math.max(20, Math.ceil(replyText.length / 4));
    const modelLabel = `${activeChatModel}:fallback`;

    await db.insert(aiUsageLogs).values({
      userId: user.id,
      courseId: course.id,
      chapterId: body.chapterId ?? retrievedChunks[0]?.chapterId ?? null,
      actionType: 'TUTOR_CHAT',
      model: modelLabel,
      promptTokens,
      completionTokens,
      costUsd: estimateTokenCostUsd(activeChatModel, promptTokens, completionTokens)
    });

    await incrementMonthlyAiQuota(user.id);

    return createVercelDataStreamResponse({
      text: replyText,
      promptTokens,
      completionTokens,
      headers: responseHeaders
    });
  }

  const openrouter = createOpenRouterClient({
    apiKey: env.OPENROUTER_API_KEY,
    appUrl: env.NEXT_PUBLIC_APP_URL
  });

  const result = streamText({
    model: openrouter(activeChatModel),
    system: buildCourseTutorSystemPrompt({
      courseTitle: course.title,
      chunks: retrievedChunks,
      studyMode: body.studyMode
    }),
    messages: body.messages.map((message) => ({
      role: message.role,
      content: message.content
    })),
    tools: createCourseTutorTools({
      db,
      userId: user.id,
      courseId: course.id
    }),
    maxSteps: planTier === 'MAX' ? 6 : 4,
    onFinish: async ({ usage }) => {
      const promptTokens = usage.promptTokens || 0;
      const completionTokens = usage.completionTokens || 0;

      await db.insert(aiUsageLogs).values({
        userId: user.id,
        courseId: course.id,
        chapterId: body.chapterId ?? retrievedChunks[0]?.chapterId ?? null,
        actionType: 'TUTOR_CHAT',
        model: activeChatModel,
        promptTokens,
        completionTokens,
        costUsd: estimateTokenCostUsd(activeChatModel, promptTokens, completionTokens)
      });

      await incrementMonthlyAiQuota(user.id);
    }
  });

  return result.toDataStreamResponse({
    headers: responseHeaders
  });
});

aiRoutes.post('/quiz', async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, autoQuizRequestSchema);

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

  const rateLimit = await checkAiRateLimit(user.id, planTier);
  if (!rateLimit.allowed) {
    throw new AppError(
      'RATE_LIMITED',
      429,
      `Rate limit exceeded (${rateLimit.limit} requests/minute). Try again after ${rateLimit.resetAtIso}.`,
      { resetAt: rateLimit.resetAtIso, limit: rateLimit.limit }
    );
  }

  const quizQuota = await checkMonthlyQuizQuota({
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

  const quota = await checkMonthlyAiQuota({
    userId: user.id,
    planTier,
    unlimitedForPro: true
  });
  if (!quota.allowed) {
    throw new AppError(
      'QUOTA_EXCEEDED',
      429,
      `Monthly AI quota reached (${quota.used}/${quota.limit}). Upgrade to Builder Pro in /pricing for unlimited Auto-Quizzes.`,
      {
        used: quota.used,
        limit: quota.limit,
        resetsAt: quota.resetsAtIso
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

  await incrementMonthlyAiQuota(user.id);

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
});

aiRoutes.post('/summary', async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, chapterSummaryRequestSchema);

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

  const quota = await checkMonthlyAiQuota({
    userId: user.id,
    planTier,
    unlimitedForPro: false
  });
  if (!quota.allowed) {
    throw new AppError(
      'QUOTA_EXCEEDED',
      429,
      `Monthly AI quota reached (${quota.used}/${quota.limit}). Upgrade to Staff Max in /pricing for 2,500 monthly messages.`,
      {
        used: quota.used,
        limit: quota.limit,
        resetsAt: quota.resetsAtIso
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

  await incrementMonthlyAiQuota(user.id);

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


aiRoutes.post('/summary', async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, chapterSummaryRequestSchema);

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

  const quota = await checkMonthlyAiQuota({
    userId: user.id,
    planTier,
    unlimitedForPro: false
  });
  if (!quota.allowed) {
    throw new AppError(
      'QUOTA_EXCEEDED',
      429,
      `Monthly AI quota reached (${quota.used}/${quota.limit}). Upgrade to Staff Max in /pricing for 2,500 monthly messages.`,
      {
        used: quota.used,
        limit: quota.limit,
        resetsAt: quota.resetsAtIso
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

  await incrementMonthlyAiQuota(user.id);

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