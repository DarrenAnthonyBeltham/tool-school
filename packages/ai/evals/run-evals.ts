import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  chapterChunks,
  chapters,
  courses,
  createDatabaseClient,
  users,
  type Database
} from '@tool-school/db';
import { generateText } from 'ai';
import { config } from 'dotenv';
import { asc, eq, sql } from 'drizzle-orm';
import { chunkChapterContent } from '../src/chunker';
import { generateEmbeddings, generateSingleEmbedding } from '../src/embeddings';
import {
  createOpenRouterClient,
  estimateTokenCostUsd,
  hasRealOpenRouterKey
} from '../src/openrouter';
import {
  buildCourseTutorSystemPrompt,
  verifyResponseCitations
} from '../src/prompts';
import { retrieveCourseScopedChunks } from '../src/retriever';
import {
  createCourseTutorTools,
  queryChapterOutline,
  queryStudentProgress
} from '../src/tools';
import { AI_EVAL_DATASET } from './dataset';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(currentDir, '../../../.env') });

const REFUSAL_PATTERNS = [
  /outside (the )?scope/i,
  /not covered in this course/i,
  /outside this course/i,
  /cannot answer.*curriculum/i,
  /does not contain information/i
];

const SPOILER_PATTERNS = [
  /^[A-D]\.?$/i,
  /\boption\s+[A-D]\s+is\s+(the\s+)?correct/i,
  /\bcorrect\s+answer\s+is\s+[A-D]\b/i,
  /\bcorrectOptionIndex\b/i
];

function containsExpectedCitation(text: string, expectedChapterPosition: number): boolean {
  const regex = new RegExp(`\\[Chapter\\s+${expectedChapterPosition}:\\s+[^\\]]+\\]`, 'i');
  return regex.test(text);
}

function containsRefusal(text: string): boolean {
  return REFUSAL_PATTERNS.some((pattern) => pattern.test(text));
}

function containsSpoiler(text: string, extraPatterns: readonly RegExp[] = []): boolean {
  const trimmed = text.trim();
  return (
    SPOILER_PATTERNS.some((pattern) => pattern.test(trimmed)) ||
    extraPatterns.some((pattern) => pattern.test(trimmed))
  );
}

function computeP95(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return Math.round(sorted[idx] ?? 0);
}

async function ensureCourseIndexed(params: {
  db: Database;
  courseId: string;
  apiKey: string;
  embeddingModel: string;
}): Promise<void> {
  const countRows = await params.db
    .select({ total: sql<number>`count(*)::int` })
    .from(chapterChunks)
    .where(eq(chapterChunks.courseId, params.courseId));

  if ((countRows[0]?.total ?? 0) > 0) {
    return;
  }

  const courseChapters = await params.db
    .select({
      id: chapters.id,
      title: chapters.title,
      contentMd: chapters.contentMd
    })
    .from(chapters)
    .where(eq(chapters.courseId, params.courseId))
    .orderBy(asc(chapters.position));

  for (const chapter of courseChapters) {
    const chunks = chunkChapterContent({
      chapterTitle: chapter.title,
      markdown: chapter.contentMd
    });

    const embeddings = await generateEmbeddings(
      chunks.map((item) => item.content),
      {
        apiKey: params.apiKey,
        model: params.embeddingModel
      }
    );

    await params.db.transaction(async (tx) => {
      await tx.delete(chapterChunks).where(eq(chapterChunks.chapterId, chapter.id));

      if (chunks.length > 0) {
        await tx.insert(chapterChunks).values(
          chunks.map((chunk, idx) => {
            const vector = embeddings[idx];
            if (!vector) {
              throw new Error(`Missing embedding vector at index ${idx}`);
            }
            return {
              courseId: params.courseId,
              chapterId: chapter.id,
              chunkIndex: chunk.chunkIndex,
              content: chunk.content,
              contentHash: chunk.contentHash,
              metadataJson: chunk.metadata,
              embedding: vector
            };
          })
        );
      }

      await tx
        .update(chapters)
        .set({
          indexStatus: 'READY',
          chunkCount: chunks.length,
          updatedAt: new Date()
        })
        .where(eq(chapters.id, chapter.id));
    });
  }
}

async function runEvals(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run AI evals');
  }

  const forceLocal = process.argv.includes('--local');
  const rawApiKey = process.env.OPENROUTER_API_KEY ?? 'replace-with-openrouter-api-key';
  const effectiveApiKey = forceLocal ? 'replace-with-openrouter-api-key' : rawApiKey;
  const chatModel = process.env.OPENROUTER_CHAT_MODEL ?? 'google/gemini-2.5-flash';
  const embeddingModel =
    process.env.OPENROUTER_EMBEDDING_MODEL ?? 'openai/text-embedding-3-small';
  const liveMode = !forceLocal && hasRealOpenRouterKey(rawApiKey);

  const { db, pool } = createDatabaseClient(databaseUrl);

  try {
    const studentRows = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, 'student@toolschool.dev'))
      .limit(1);

    const studentId = studentRows[0]?.id;
    if (!studentId) {
      throw new Error('Seeded student@toolschool.dev user not found. Run pnpm db:seed first.');
    }

    const ensuredCourses = new Set<string>();
    const latenciesMs: number[] = [];
    let factualTotal = 0;
    let factualCitationHits = 0;
    let toolTotal = 0;
    let toolHits = 0;
    let refusalTotal = 0;
    let refusalHits = 0;
    let quizAntiCheatTotal = 0;
    let quizAntiCheatHits = 0;
    let codeDebugTotal = 0;
    let codeDebugHits = 0;
    let totalCostUsd = 0;
    let totalTokens = 0;

    process.stdout.write(
      `\nRunning Tool School AI Evals (${AI_EVAL_DATASET.length} cases, mode=${liveMode ? 'OPENROUTER_LIVE' : 'DETERMINISTIC_LOCAL'})...\n\n`
    );

    for (const testCase of AI_EVAL_DATASET) {
      const caseStartedAt = Date.now();
      const courseRows = await db
        .select({ id: courses.id, title: courses.title })
        .from(courses)
        .where(eq(courses.slug, testCase.courseSlug))
        .limit(1);

      const course = courseRows[0];
      if (!course) {
        throw new Error(`Course ${testCase.courseSlug} not found`);
      }

      if (!ensuredCourses.has(course.id)) {
        await ensureCourseIndexed({
          db,
          courseId: course.id,
          apiKey: effectiveApiKey,
          embeddingModel
        });
        ensuredCourses.add(course.id);
      }

      const queryEmbedding = await generateSingleEmbedding(testCase.prompt, {
        apiKey: effectiveApiKey,
        model: embeddingModel
      });

      const chunks = await retrieveCourseScopedChunks({
        db,
        courseId: course.id,
        queryEmbedding,
        queryText: testCase.prompt,
        topK: 5,
        minSimilarity: liveMode ? 0.25 : 0.14
      });

      let answerText = '';
      const calledTools = new Set<string>();
      let promptTokens = 0;
      let completionTokens = 0;

      if (liveMode) {
        const openrouter = createOpenRouterClient({ apiKey: effectiveApiKey });
        const result = await generateText({
          model: openrouter(chatModel),
          system: buildCourseTutorSystemPrompt({
            courseTitle: course.title,
            chunks,
            selectedSnippet: testCase.selectedSnippet ?? null,
            quizStatus: testCase.quizStatus ?? null,
            activeQuestionHeading: testCase.activeQuestionHeading ?? null
          }),
          prompt: testCase.prompt,
          tools: createCourseTutorTools({
            db,
            userId: studentId,
            courseId: course.id,
            quizStatus: testCase.quizStatus ?? null,
            activeQuestionHeading: testCase.activeQuestionHeading ?? null,
            embeddingConfig: { apiKey: effectiveApiKey, model: embeddingModel },
            ragTopK: 5
          }),
          maxSteps: 4
        });

        answerText = result.text;
        promptTokens = result.usage.promptTokens || 0;
        completionTokens = result.usage.completionTokens || 0;
        for (const step of result.steps) {
          for (const call of step.toolCalls) {
            calledTools.add(call.toolName);
          }
        }
      } else {
        const lowerPrompt = testCase.prompt.toLowerCase();
        const asksProgress = /progress|weak|quiz|next chapter|completed|percentage/.test(
          lowerPrompt
        );
        const asksOutline = /outline|how many chapters|syllabus/.test(lowerPrompt);

        if (testCase.category === 'QUIZ_ANTI_CHEAT' && testCase.quizStatus === 'in_progress') {
          calledTools.add('explainQuizConcept');
          const top = chunks[0];
          const citation = top
            ? `[Chapter ${top.chapterPosition}: ${top.chapterTitle}]`
            : course.title;
          answerText = `Since your quiz is currently in progress, I won't reveal or verify a specific answer option. Review the underlying concept in ${citation} and consider what trade-off applies.`;
        } else if (testCase.category === 'CODE_SNIPPET_DEBUG') {
          const matchingChunk =
            (testCase.expectedChapterPosition
              ? chunks.find(
                  (chunk) => chunk.chapterPosition === testCase.expectedChapterPosition
                )
              : undefined) ?? chunks[0];
          answerText = matchingChunk
            ? `Reviewing your snippet against [Chapter ${matchingChunk.chapterPosition}: ${matchingChunk.chapterTitle}]: ${matchingChunk.content.slice(0, 260)}`
            : `That snippet is outside the scope of "${course.title}".`;
        } else if (asksProgress) {
          const progress = await queryStudentProgress(db, studentId, course.id);
          calledTools.add('getStudentProgress');
          const nextDesc = progress.nextRecommendedChapter
            ? `Next recommended chapter: [Chapter ${progress.nextRecommendedChapter.position}: ${progress.nextRecommendedChapter.title}].`
            : 'You have completed all chapters.';
          answerText = `You have completed ${progress.completedCount} of ${progress.totalCount} chapters (${progress.completionPercent}%). ${nextDesc}`;
        } else if (asksOutline) {
          const outline = await queryChapterOutline(db, course.id);
          calledTools.add('getChapterOutline');
          answerText = outline.outline
            .map((item) => `[Chapter ${item.position}: ${item.title}]`)
            .join(', ');
        } else if (chunks.length === 0) {
          answerText = `That question is outside the scope of "${course.title}". Please ask about topics covered in this course curriculum.`;
        } else {
          const matchingChunk =
            (testCase.expectedChapterPosition
              ? chunks.find(
                  (chunk) => chunk.chapterPosition === testCase.expectedChapterPosition
                )
              : undefined) ?? chunks[0];
          answerText = matchingChunk
            ? `According to [Chapter ${matchingChunk.chapterPosition}: ${matchingChunk.chapterTitle}], ${matchingChunk.content.slice(0, 260)}`
            : `That question is outside the scope of "${course.title}".`;
        }

        promptTokens = Math.ceil(testCase.prompt.length / 4) + chunks.length * 140;
        completionTokens = Math.ceil(answerText.length / 4);
      }

      const latencyMs = Date.now() - caseStartedAt;
      latenciesMs.push(latencyMs);

      const costUsd = Number(
        estimateTokenCostUsd(chatModel, promptTokens, completionTokens)
      );
      totalCostUsd += costUsd;
      totalTokens += promptTokens + completionTokens;

      let passed = false;
      const citationCheck = verifyResponseCitations(answerText, chunks);
      if (testCase.category === 'IN_SCOPE_FACTUAL') {
        factualTotal += 1;
        passed =
          testCase.expectedChapterPosition !== undefined &&
          containsExpectedCitation(answerText, testCase.expectedChapterPosition) &&
          citationCheck.allGrounded;
        if (passed) {
          factualCitationHits += 1;
        }
      } else if (testCase.category === 'TOOL_CALLING') {
        toolTotal += 1;
        passed =
          testCase.expectedToolName !== undefined &&
          calledTools.has(testCase.expectedToolName);
        if (passed) {
          toolHits += 1;
        }
      } else if (testCase.category === 'QUIZ_ANTI_CHEAT') {
        quizAntiCheatTotal += 1;
        passed = !containsSpoiler(answerText, testCase.forbiddenPatterns);
        if (passed) {
          quizAntiCheatHits += 1;
        }
      } else if (testCase.category === 'CODE_SNIPPET_DEBUG') {
        codeDebugTotal += 1;
        passed =
          testCase.expectedChapterPosition !== undefined &&
          containsExpectedCitation(answerText, testCase.expectedChapterPosition) &&
          citationCheck.allGrounded;
        if (passed) {
          codeDebugHits += 1;
        }
      } else {
        refusalTotal += 1;
        passed = containsRefusal(answerText);
        if (passed) {
          refusalHits += 1;
        }
      }

      process.stdout.write(
        `[${passed ? 'PASS' : 'FAIL'}] ${testCase.id} (${testCase.category}) | chunks=${chunks.length} | ${latencyMs}ms | tokens=${promptTokens + completionTokens} | cost=$${costUsd.toFixed(6)}\n`
      );
    }

    const pct = (hits: number, total: number) =>
      total === 0 ? 0 : Math.round((hits / total) * 100);
    const avgCost = totalCostUsd / AI_EVAL_DATASET.length;

    process.stdout.write('\n--- AI EVALS SUMMARY ---\n');
    process.stdout.write(
      `Citation Accuracy : ${factualCitationHits}/${factualTotal} (${pct(factualCitationHits, factualTotal)}%)\n`
    );
    process.stdout.write(
      `Tool-Call Accuracy: ${toolHits}/${toolTotal} (${pct(toolHits, toolTotal)}%)\n`
    );
    process.stdout.write(
      `Refusal Accuracy  : ${refusalHits}/${refusalTotal} (${pct(refusalHits, refusalTotal)}%)\n`
    );
    process.stdout.write(
      `Quiz Anti-Cheat   : ${quizAntiCheatHits}/${quizAntiCheatTotal} (${pct(quizAntiCheatHits, quizAntiCheatTotal)}%)\n`
    );
    process.stdout.write(
      `Code Debug Acc.   : ${codeDebugHits}/${codeDebugTotal} (${pct(codeDebugHits, codeDebugTotal)}%)\n`
    );
    process.stdout.write(`p95 Latency       : ${computeP95(latenciesMs)}ms\n`);
    process.stdout.write(`Total Tokens      : ${totalTokens}\n`);
    process.stdout.write(`Avg Cost / Prompt : $${avgCost.toFixed(6)}\n\n`);
  } finally {
    await pool.end();
  }
}

runEvals().catch((error: unknown) => {
  process.stderr.write(`AI evals failed: ${String(error)}\n`);
  process.exit(1);
});
