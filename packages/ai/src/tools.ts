import { chapterProgress, chapters, type Database } from '@tool-school/db';
import {
  canUseQuizDifficulty,
  practiceChallengeSchema,
  quizDifficultySchema,
  type AiStudyMode,
  type ChatQuizStatus,
  type ChatStreamEvent,
  type PlanTier,
  type PracticeChallenge,
  type QuizDifficulty
} from '@tool-school/shared';
import { generateObject, tool } from 'ai';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { AI_TUNING } from './config';
import {
  computeDeterministicEmbedding,
  generateSingleEmbedding,
  type EmbeddingConfig
} from './embeddings';
import { createOpenRouterClient, hasRealOpenRouterKey } from './openrouter';
import { retrieveCourseScopedChunks } from './retriever';

export const MODULE_3D_NODE_WHITELIST: Record<string, readonly string[]> = {
  'system-architecture': [
    'client-browser',
    'caddy-proxy',
    'hono-api',
    'redis-lua',
    'pgvector-db',
    'bullmq-worker',
    'openrouter-llm'
  ],
  'rag-pipeline': [
    'client-app',
    'hono-api',
    'redis-cache',
    'pgvector-db',
    'bullmq-worker',
    'openrouter-llm'
  ],
  'rate-limiting': [
    'client-app',
    'hono-api',
    'redis-zset',
    'lua-script',
    'postgres-ledger'
  ]
};

export function resolveAllowed3dNodes(
  moduleId?: string | null,
  visibleNodeIds?: readonly string[]
): string[] {
  if (visibleNodeIds && visibleNodeIds.length > 0) {
    const seen = new Set<string>();
    for (const rawId of visibleNodeIds) {
      const trimmed = rawId.trim();
      if (trimmed.length > 0) {
        seen.add(trimmed);
      }
    }
    return Array.from(seen);
  }
  if (moduleId && MODULE_3D_NODE_WHITELIST[moduleId]) {
    return [...MODULE_3D_NODE_WHITELIST[moduleId]];
  }
  return [];
}

export interface StudentProgressReport {
  courseId: string;
  completedCount: number;
  totalCount: number;
  completionPercent: number;
  nextRecommendedChapter: {
    position: number;
    title: string;
    slug: string;
  } | null;
  weakQuizChapters: Array<{
    position: number;
    title: string;
    quizScore: number;
  }>;
  chapters: Array<{
    position: number;
    title: string;
    isCompleted: boolean;
    quizScore: number | null;
  }>;
}

export interface CreateCourseTutorToolsParams {
  db: Database;
  userId: string;
  courseId: string;
  planTier?: PlanTier;
  studyMode?: AiStudyMode;
  activeChapterId?: string | null;
  quizStatus?: ChatQuizStatus | null;
  activeQuestionHeading?: string | null;
  moduleId?: string | null;
  allowed3dNodeIds?: readonly string[];
  embeddingConfig?: EmbeddingConfig;
  chatModelConfig?: {
    apiKey: string;
    model: string;
    appUrl?: string;
  };
  ragTopK?: number;
  minSimilarity?: number;
  onEmitStreamEvent?: (event: ChatStreamEvent) => void;
}

async function resolveQueryEmbedding(
  query: string,
  embeddingConfig?: EmbeddingConfig
): Promise<number[]> {
  if (embeddingConfig) {
    return generateSingleEmbedding(query, embeddingConfig);
  }
  return computeDeterministicEmbedding(query);
}

export async function queryStudentProgress(
  db: Database,
  userId: string,
  courseId: string
): Promise<StudentProgressReport> {
  const [courseChapters, progressRows] = await Promise.all([
    db
      .select({
        id: chapters.id,
        position: chapters.position,
        title: chapters.title,
        slug: chapters.slug
      })
      .from(chapters)
      .where(eq(chapters.courseId, courseId))
      .orderBy(asc(chapters.position)),
    db
      .select({
        chapterId: chapterProgress.chapterId,
        isCompleted: chapterProgress.isCompleted,
        quizScore: chapterProgress.quizScore
      })
      .from(chapterProgress)
      .innerJoin(chapters, eq(chapterProgress.chapterId, chapters.id))
      .where(and(eq(chapterProgress.userId, userId), eq(chapters.courseId, courseId)))
  ]);

  const progressMap = new Map(
    progressRows.map((row) => [
      row.chapterId,
      { isCompleted: row.isCompleted, quizScore: row.quizScore }
    ])
  );

  const chapterSummaries = courseChapters.map((chapter) => {
    const record = progressMap.get(chapter.id);
    return {
      position: chapter.position,
      title: chapter.title,
      slug: chapter.slug,
      isCompleted: record?.isCompleted ?? false,
      quizScore: record?.quizScore ?? null
    };
  });

  const completedCount = chapterSummaries.filter((item) => item.isCompleted).length;
  const totalCount = chapterSummaries.length;
  const nextChapter = chapterSummaries.find((item) => !item.isCompleted) ?? null;
  const weakQuizChapters = chapterSummaries
    .filter((item) => item.quizScore !== null && item.quizScore < 80)
    .map((item) => ({
      position: item.position,
      title: item.title,
      quizScore: item.quizScore ?? 0
    }));

  return {
    courseId,
    completedCount,
    totalCount,
    completionPercent: totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100),
    nextRecommendedChapter: nextChapter
      ? {
          position: nextChapter.position,
          title: nextChapter.title,
          slug: nextChapter.slug
        }
      : null,
    weakQuizChapters,
    chapters: chapterSummaries.map((item) => ({
      position: item.position,
      title: item.title,
      isCompleted: item.isCompleted,
      quizScore: item.quizScore
    }))
  };
}

export async function queryChapterOutline(db: Database, courseId: string) {
  const rows = await db
    .select({
      position: chapters.position,
      title: chapters.title,
      slug: chapters.slug,
      isFreePreview: chapters.isFreePreview,
      indexStatus: chapters.indexStatus,
      chunkCount: chapters.chunkCount
    })
    .from(chapters)
    .where(eq(chapters.courseId, courseId))
    .orderBy(asc(chapters.position));

  return {
    courseId,
    chapterCount: rows.length,
    outline: rows
  };
}

export async function executeSearchCurriculum(
  params: CreateCourseTutorToolsParams,
  input: { query: string; topK?: number }
) {
  const maxTopK = params.ragTopK ?? AI_TUNING.retrieverDefaultTopK;
  const topK = Math.min(input.topK ?? maxTopK, maxTopK);
  const queryEmbedding = await resolveQueryEmbedding(input.query, params.embeddingConfig);
  const chunks = await retrieveCourseScopedChunks({
    db: params.db,
    courseId: params.courseId,
    queryEmbedding,
    queryText: input.query,
    activeChapterId: params.activeChapterId,
    topK,
    minSimilarity: params.minSimilarity
  });

  return {
    courseId: params.courseId,
    count: chunks.length,
    results: chunks.map((chunk) => ({
      chapterPosition: chunk.chapterPosition,
      chapterTitle: chunk.chapterTitle,
      chapterSlug: chunk.chapterSlug,
      heading: chunk.heading,
      anchorSlug: chunk.anchorSlug ?? null,
      chunkType: chunk.chunkType ?? 'concept',
      similarity: chunk.similarity,
      excerpt: chunk.content.slice(0, 700)
    }))
  };
}

export async function executeExplainQuizConcept(
  params: CreateCourseTutorToolsParams,
  input: { conceptQuery: string; chapterId?: string }
) {
  const normalizedChapterId =
    input.chapterId && input.chapterId.trim().length > 0 ? input.chapterId : undefined;
  const targetChapterId = normalizedChapterId ?? params.activeChapterId ?? null;
  const topK = Math.min(3, params.ragTopK ?? 4);
  const queryEmbedding = await resolveQueryEmbedding(
    input.conceptQuery,
    params.embeddingConfig
  );
  const chunks = await retrieveCourseScopedChunks({
    db: params.db,
    courseId: params.courseId,
    queryEmbedding,
    queryText: input.conceptQuery,
    activeChapterId: targetChapterId,
    topK,
    minSimilarity: params.minSimilarity
  });
  const antiCheatActive = params.quizStatus === 'in_progress';

  return {
    antiCheatActive,
    activeQuestionHeading: params.activeQuestionHeading ?? null,
    guidanceConstraint: antiCheatActive
      ? 'ACTIVE_QUIZ_NO_SPOILERS: Explain the underlying curriculum concept and ask a Socratic guiding question. Never reveal, confirm, or eliminate answer options.'
      : null,
    concepts: chunks.map((chunk) => ({
      chapterPosition: chunk.chapterPosition,
      chapterTitle: chunk.chapterTitle,
      heading: chunk.heading,
      excerpt: chunk.content.slice(0, 600)
    }))
  };
}

export async function executeGeneratePracticeChallenge(
  params: CreateCourseTutorToolsParams,
  input: { topic?: string; difficulty?: QuizDifficulty }
): Promise<
  | {
      locked: true;
      requiredPlan: 'PRO' | 'MAX';
      upgradeUrl: string;
      message: string;
    }
  | {
      locked: false;
      blocked: true;
      message: string;
    }
  | {
      locked: false;
      blocked: false;
      challenge: PracticeChallenge;
    }
> {
  const planTier = params.planTier ?? 'FREE';
  const defaultDifficulty: QuizDifficulty =
    params.studyMode === 'INTERVIEW'
      ? 'INTERVIEW'
      : params.studyMode === 'ARCHITECT'
        ? 'APPLIED'
        : 'STANDARD';
  const difficulty = input.difficulty ?? defaultDifficulty;

  if (planTier === 'FREE') {
    return {
      locked: true,
      requiredPlan: 'PRO',
      upgradeUrl: '/pricing',
      message: 'Custom Practice Challenges require Builder Pro or Staff Max.'
    };
  }

  if (!canUseQuizDifficulty(planTier, difficulty)) {
    return {
      locked: true,
      requiredPlan: 'MAX',
      upgradeUrl: '/pricing',
      message: `${difficulty} practice challenges require Staff Max.`
    };
  }

  if (params.quizStatus === 'in_progress') {
    return {
      locked: false,
      blocked: true,
      message:
        'Complete and submit your active chapter quiz before generating a new practice challenge.'
    };
  }

  const progress = await queryStudentProgress(params.db, params.userId, params.courseId);
  const targetChapterTitle =
    progress.weakQuizChapters[0]?.title ??
    progress.nextRecommendedChapter?.title ??
    progress.chapters[0]?.title ??
    'Current Course Curriculum';
  const focusTopic = input.topic?.trim() || targetChapterTitle;
  const queryEmbedding = await resolveQueryEmbedding(focusTopic, params.embeddingConfig);
  const chunks = await retrieveCourseScopedChunks({
    db: params.db,
    courseId: params.courseId,
    queryEmbedding,
    queryText: focusTopic,
    activeChapterId: params.activeChapterId,
    topK: 3,
    minSimilarity: params.minSimilarity
  });
  const contextExcerpt =
    chunks.map((chunk) => `[Chapter ${chunk.chapterPosition}: ${chunk.chapterTitle}]\n${chunk.content.slice(0, 700)}`).join('\n\n') ||
    targetChapterTitle;

  if (params.chatModelConfig && hasRealOpenRouterKey(params.chatModelConfig.apiKey)) {
    const openrouter = createOpenRouterClient({
      apiKey: params.chatModelConfig.apiKey,
      appUrl: params.chatModelConfig.appUrl
    });
    const { object } = await generateObject({
      model: openrouter(params.chatModelConfig.model),
      schema: practiceChallengeSchema,
      system:
        'You are a senior engineering mentor for Tool School. Generate one concise, hands-on practice challenge and rubric strictly grounded in the provided course excerpt.',
      prompt: `Difficulty: ${difficulty}\nTarget Chapter: ${targetChapterTitle}\nFocus Topic: ${focusTopic}\n\nCOURSE EXCERPT:\n${contextExcerpt}`
    });
    return {
      locked: false,
      blocked: false,
      challenge: object
    };
  }

  const challenge = practiceChallengeSchema.parse({
    title: `${difficulty} Drill: ${focusTopic}`.slice(0, 160),
    difficulty,
    targetChapterTitle,
    scenario: `You are reviewing a production implementation covering "${focusTopic}" grounded in "${targetChapterTitle}".`,
    prompt: `Design and justify the key implementation invariants, trade-offs, and failure handling for "${focusTopic}".`,
    starterHints: [
      `Review the core mechanism introduced in "${targetChapterTitle}".`,
      'Call out at least one operational trade-off or failure mode.'
    ],
    evaluationRubric: [
      `Accurately applies concepts grounded in "${targetChapterTitle}".`,
      'Identifies concrete failure modes, constraints, or verification steps.'
    ]
  });

  return {
    locked: false,
    blocked: false,
    challenge
  };
}

export function executeHighlight3DNode(
  params: Pick<
    CreateCourseTutorToolsParams,
    'moduleId' | 'allowed3dNodeIds' | 'onEmitStreamEvent'
  >,
  input: { nodeId: string; reason: string }
) {
  const allowedNodes = resolveAllowed3dNodes(params.moduleId, params.allowed3dNodeIds);
  if (allowedNodes.length === 0) {
    return {
      highlighted: false,
      error: 'No active 3D architecture module is open on the current page.'
    };
  }
  if (!allowedNodes.includes(input.nodeId)) {
    return {
      highlighted: false,
      error: `Unknown 3D node "${input.nodeId}".`,
      allowedNodeIds: allowedNodes
    };
  }

  params.onEmitStreamEvent?.({
    type: '3d-focus',
    nodeId: input.nodeId,
    reason: input.reason
  });

  return {
    highlighted: true,
    nodeId: input.nodeId,
    reason: input.reason
  };
}

export function createCourseTutorTools(params: CreateCourseTutorToolsParams) {
  return {
    getStudentProgress: tool({
      description:
        'Fetch the authenticated student completion status, quiz scores, weak chapters, and recommended next chapter for this course.',
      parameters: z.object({}),
      execute: async () =>
        queryStudentProgress(params.db, params.userId, params.courseId)
    }),
    getChapterOutline: tool({
      description:
        'Fetch the ordered chapter outline and indexing status of the current course.',
      parameters: z.object({}),
      execute: async () => queryChapterOutline(params.db, params.courseId)
    }),
    searchCurriculum: tool({
      description:
        'Search across indexed chapters, code blocks, and hands-on labs of the current course using hybrid vector and keyword retrieval.',
      parameters: z.object({
        query: z.string().trim().min(2).max(400),
        topK: z.number().int().min(1).max(10).optional()
      }),
      execute: async (input) => executeSearchCurriculum(params, input)
    }),
    explainQuizConcept: tool({
      description:
        'Retrieve underlying curriculum concepts related to a quiz topic without accessing or revealing correct quiz answers.',
      parameters: z.object({
        conceptQuery: z.string().trim().min(2).max(300),
        chapterId: z.union([z.string().uuid(), z.literal('')]).optional()
      }),
      execute: async (input) => executeExplainQuizConcept(params, input)
    }),
    generatePracticeChallenge: tool({
      description:
        'Generate a targeted mini architecture or coding practice challenge and rubric based on the student weak topics. Available on Builder Pro and Staff Max.',
      parameters: z.object({
        topic: z.string().trim().min(2).max(200).optional(),
        difficulty: quizDifficultySchema.optional()
      }),
      execute: async (input) => executeGeneratePracticeChallenge(params, input)
    }),
    highlight3DNode: tool({
      description:
        'Focus and highlight a specific subsystem node inside the active 3D architecture module when one is open.',
      parameters: z.object({
        nodeId: z.string().trim().min(1).max(120),
        reason: z.string().trim().min(3).max(300)
      }),
      execute: async (input) => executeHighlight3DNode(params, input)
    })
  };
}
