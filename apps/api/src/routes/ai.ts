import {
  buildCourseTutorSystemPrompt,
  createCourseTutorTools,
  createOpenRouterClient,
  estimateTokenCostUsd,
  generateChapterAutoQuiz,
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
  type RetrievedChunkCitation
} from '@tool-school/shared';
import { streamText } from 'ai';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { db } from '../lib/db';
import { hasActiveEnrollmentCached } from '../lib/enrollment-cache';
import {
  checkAiRateLimit,
  checkMonthlyAiQuota,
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

  const topChunks = params.chunks.slice(0, 2);
  const excerpts = topChunks.map((chunk) => {
    const citation = `[Chapter ${chunk.chapterPosition}: ${chunk.chapterTitle}]`;
    const snippet = chunk.content.replace(/^#{1,3}\s+/gm, '').trim().slice(0, 420);
    return `${citation}\n${snippet}`;
  });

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

  const rateLimit = await checkAiRateLimit(user.id);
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
    unlimitedForPro: false
  });
  if (!quota.allowed) {
    throw new AppError(
      'QUOTA_EXCEEDED',
      429,
      `Monthly AI Tutor quota reached (${quota.used}/${quota.limit}). Resets at ${quota.resetsAtIso}. Upgrade to AI Pro in /billing for higher limits.`,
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

  const retrievedChunks = await retrieveCourseScopedChunks({
    db,
    courseId: course.id,
    queryEmbedding,
    topK: 5,
    minSimilarity: liveOpenRouter ? 0.25 : 0.14
  });

  const responseHeaders = {
    'X-RateLimit-Limit': String(rateLimit.limit),
    'X-RateLimit-Remaining': String(rateLimit.remaining),
    'X-RateLimit-Reset': rateLimit.resetAtIso,
    'X-Quota-Remaining': String(Math.max(0, quota.remaining - 1)),
    'X-Quota-Reset': quota.resetsAtIso
  };

  if (!liveOpenRouter) {
    const replyText = await buildDeterministicTutorReply({
      userId: user.id,
      courseId: course.id,
      courseTitle: course.title,
      prompt: lastUserMessage.content,
      chunks: retrievedChunks
    });

    const promptTokens =
      Math.ceil(lastUserMessage.content.length / 4) + retrievedChunks.length * 140;
    const completionTokens = Math.max(20, Math.ceil(replyText.length / 4));
    const modelLabel = `${env.OPENROUTER_CHAT_MODEL}:fallback`;

    await db.insert(aiUsageLogs).values({
      userId: user.id,
      courseId: course.id,
      chapterId: body.chapterId ?? retrievedChunks[0]?.chapterId ?? null,
      actionType: 'TUTOR_CHAT',
      model: modelLabel,
      promptTokens,
      completionTokens,
      costUsd: estimateTokenCostUsd(
        env.OPENROUTER_CHAT_MODEL,
        promptTokens,
        completionTokens
      )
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
    model: openrouter(env.OPENROUTER_CHAT_MODEL),
    system: buildCourseTutorSystemPrompt({
      courseTitle: course.title,
      chunks: retrievedChunks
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
    maxSteps: 4,
    onFinish: async ({ usage }) => {
      const promptTokens = usage.promptTokens || 0;
      const completionTokens = usage.completionTokens || 0;

      await db.insert(aiUsageLogs).values({
        userId: user.id,
        courseId: course.id,
        chapterId: body.chapterId ?? retrievedChunks[0]?.chapterId ?? null,
        actionType: 'TUTOR_CHAT',
        model: env.OPENROUTER_CHAT_MODEL,
        promptTokens,
        completionTokens,
        costUsd: estimateTokenCostUsd(
          env.OPENROUTER_CHAT_MODEL,
          promptTokens,
          completionTokens
        )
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

  const rateLimit = await checkAiRateLimit(user.id);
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
    unlimitedForPro: true
  });
  if (!quota.allowed) {
    throw new AppError(
      'QUOTA_EXCEEDED',
      429,
      `Monthly AI quota reached (${quota.used}/${quota.limit}). Upgrade to AI Pro in /billing for unlimited Auto-Quizzes.`,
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
    chapterContent: chapter.contentMd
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
    usage: {
      model: generated.model,
      promptTokens: generated.promptTokens,
      completionTokens: generated.completionTokens,
      costUsd: generated.costUsd
    }
  });
});