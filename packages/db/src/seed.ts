import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COURSE_CATEGORIES, type PlanTier, type UserRole } from '@tool-school/shared';
import { hashPassword } from 'better-auth/crypto';
import { config } from 'dotenv';
import { and, eq } from 'drizzle-orm';
import { createDatabaseClient, type Database } from './client';
import {
  accounts,
  chapterProgress,
  chapters,
  courses,
  enrollments,
  users
} from './schema/index';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(currentDir, '../../../.env') });

interface SeedUserSpec {
  email: string;
  name: string;
  role: UserRole;
  planTier: PlanTier;
  password: string;
}

async function upsertSeedUser(db: Database, spec: SeedUserSpec): Promise<string> {
  const existingUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, spec.email))
    .limit(1);

  let userId = existingUsers[0]?.id;

  if (!userId) {
    const inserted = await db
      .insert(users)
      .values({
        email: spec.email,
        name: spec.name,
        emailVerified: true,
        role: spec.role,
        planTier: spec.planTier
      })
      .returning({ id: users.id });

    const createdUser = inserted[0];
    if (!createdUser) {
      throw new Error(`Failed to insert seed user ${spec.email}`);
    }
    userId = createdUser.id;
  } else {
    await db
      .update(users)
      .set({
        name: spec.name,
        emailVerified: true,
        role: spec.role,
        planTier: spec.planTier,
        updatedAt: new Date()
      })
      .where(eq(users.id, userId));
  }

  const passwordHash = await hashPassword(spec.password);

  const existingAccount = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, 'credential')))
    .limit(1);

  if (!existingAccount[0]) {
    await db.insert(accounts).values({
      userId,
      accountId: userId,
      providerId: 'credential',
      password: passwordHash
    });
  } else {
    await db
      .update(accounts)
      .set({
        password: passwordHash,
        updatedAt: new Date()
      })
      .where(eq(accounts.id, existingAccount[0].id));
  }

  return userId;
}

async function seedDatabase(): Promise<void> {
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.ALLOW_DEMO_SEED !== 'true'
  ) {
    throw new Error(
      'Refusing to run demo seed in production without ALLOW_DEMO_SEED=true'
    );
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required');
  }

  const { db, pool } = createDatabaseClient(databaseUrl);

  try {
    await upsertSeedUser(db, {
      email: 'admin@toolschool.dev',
      name: 'Nadia Kusuma',
      role: 'ADMIN',
      planTier: 'PRO',
      password: 'Password123!'
    });

    const creatorId = await upsertSeedUser(db, {
      email: 'creator@toolschool.dev',
      name: 'Bima Pratama',
      role: 'CREATOR',
      planTier: 'PRO',
      password: 'Password123!'
    });

    const studentId = await upsertSeedUser(db, {
      email: 'student@toolschool.dev',
      name: 'Raka Wijaya',
      role: 'STUDENT',
      planTier: 'FREE',
      password: 'Password123!'
    });

    const seedCourses = [
      {
        slug: 'production-rag-systems-with-pgvector',
        title: 'Production RAG Systems with PostgreSQL & pgvector',
        summary:
          'Architect tenant-isolated retrieval pipelines using PostgreSQL 16, HNSW cosine indexes, hybrid metadata filtering, citation grounding, and automated evaluation harnesses.',
        category: COURSE_CATEGORIES[0],
        level: 'ADVANCED' as const,
        priceIdr: 349000,
        status: 'PUBLISHED' as const,
        chapters: [
          {
            position: 1,
            slug: 'why-pgvector-beats-separate-vector-stores',
            title: 'Why pgvector Beats Separate Vector Stores for SaaS',
            isFreePreview: true,
            contentMd:
              '# Why pgvector Beats Separate Vector Stores\n\nRunning embeddings inside PostgreSQL eliminates dual-write drift between relational access control and vector search. By combining a B-tree filter on `course_id` with an HNSW index on `embedding vector_cosine_ops`, you enforce strict tenant boundaries inside a single ACID transaction.\n\n## Key Architectural Guarantees\n\n- Atomic replacement of chapter chunks during re-indexing.\n- Zero network hop between authorization metadata and similarity ranking.\n- Predictable operational footprint on standard Postgres backups.'
          },
          {
            position: 2,
            slug: 'chunking-strategies-and-overlap-tuning',
            title: 'Chunking Strategies & Overlap Tuning for Technical Docs',
            isFreePreview: false,
            contentMd:
              '# Chunking Strategies & Overlap Tuning\n\nFixed-character splits break Markdown code blocks and lose heading context. Structure-aware chunkers split along `##` and `###` boundaries first, target roughly 600 tokens per chunk with 100-token overlap, and store `chapterTitle`, `heading`, and `page` in `metadata_json` so every LLM citation resolves cleanly.'
          },
          {
            position: 3,
            slug: 'postgresql-hnsw-indexing-and-explain-analyze',
            title: 'PostgreSQL HNSW Indexing & EXPLAIN ANALYZE Benchmarks',
            isFreePreview: false,
            contentMd:
              '# PostgreSQL HNSW Indexing & EXPLAIN ANALYZE\n\nAn HNSW graph index trades modest RAM overhead for sub-10ms cosine similarity queries across hundreds of thousands of vectors. Always inspect query plans with `EXPLAIN (ANALYZE, BUFFERS)` and verify `Index Scan using chapter_chunks_embedding_hnsw_idx` rather than sequential scans.'
          }
        ]
      },
      {
        slug: 'typescript-monorepo-playbook-turborepo-hono',
        title: 'TypeScript Monorepo Playbook: Turborepo, Next.js & Hono',
        summary:
          'Build end-to-end type-safe SaaS platforms with strict TypeScript contracts, shared Zod validation, React Server Components, and low-latency Hono REST APIs.',
        category: COURSE_CATEGORIES[1],
        level: 'INTERMEDIATE' as const,
        priceIdr: 249000,
        status: 'PUBLISHED' as const,
        chapters: [
          {
            position: 1,
            slug: 'designing-strict-workspace-boundaries',
            title: 'Designing Strict Workspace Boundaries with pnpm',
            isFreePreview: true,
            contentMd:
              '# Designing Strict Workspace Boundaries\n\nKeep domain contracts in `packages/shared`, schema definitions in `packages/db`, and UI primitives in `packages/ui`. Never import database clients into `apps/web`; route all mutations and protected reads through your versioned API layer.'
          },
          {
            position: 2,
            slug: 'idempotent-webhooks-and-acid-ledgers',
            title: 'Idempotent Payment Webhooks & ACID Payout Ledgers',
            isFreePreview: false,
            contentMd:
              '# Idempotent Payment Webhooks & ACID Ledgers\n\nPayment providers retry webhooks aggressively. Always verify the HMAC signature before parsing business state, deduplicate via a unique `webhook_events.event_id` constraint, and commit order settlement, enrollment activation, and ledger inserts in one database transaction.'
          }
        ]
      },
      {
        slug: 'system-design-interview-playbook-backend',
        title: 'Backend System Design Interview Playbook',
        summary:
          'Master high-throughput API rate limiting, distributed queues, database indexing trade-offs, and back-of-the-envelope capacity planning for Staff and Senior interviews.',
        category: COURSE_CATEGORIES[3],
        level: 'BEGINNER' as const,
        priceIdr: 199000,
        status: 'PUBLISHED' as const,
        chapters: [
          {
            position: 1,
            slug: 'sliding-window-rate-limiters-with-redis',
            title: 'Sliding-Window Rate Limiters with Redis',
            isFreePreview: true,
            contentMd:
              '# Sliding-Window Rate Limiters with Redis\n\nFixed windows allow boundary bursts up to 2x the intended quota. A Redis sorted set (`ZREMRANGEBYSCORE`, `ZADD`, `ZCARD`, `EXPIRE`) or atomic Lua script enforces smooth sliding-window limits with millisecond accuracy.'
          },
          {
            position: 2,
            slug: 'async-job-queues-and-exponential-backoff',
            title: 'Async Job Queues, Dead Letters & Exponential Backoff',
            isFreePreview: false,
            contentMd:
              '# Async Job Queues & Exponential Backoff\n\nDecouple slow external API calls such as PDF extraction and embedding generation from HTTP request threads. Return HTTP `202 Accepted`, enqueue jobs in BullMQ with jittered exponential backoff, and expose live job state transitions in PostgreSQL.'
          }
        ]
      }
    ];

    let firstCourseId: string | undefined;
    let firstChapterId: string | undefined;

    for (const courseSeed of seedCourses) {
      const upsertedCourse = await db
        .insert(courses)
        .values({
          creatorId,
          slug: courseSeed.slug,
          title: courseSeed.title,
          summary: courseSeed.summary,
          category: courseSeed.category,
          level: courseSeed.level,
          priceIdr: courseSeed.priceIdr,
          status: courseSeed.status
        })
        .onConflictDoUpdate({
          target: courses.slug,
          set: {
            title: courseSeed.title,
            summary: courseSeed.summary,
            category: courseSeed.category,
            level: courseSeed.level,
            priceIdr: courseSeed.priceIdr,
            status: courseSeed.status,
            updatedAt: new Date()
          }
        })
        .returning({ id: courses.id });

      const courseId = upsertedCourse[0]?.id;
      if (!courseId) {
        throw new Error(`Failed to upsert course ${courseSeed.slug}`);
      }

      if (!firstCourseId) {
        firstCourseId = courseId;
      }

      for (const chapterSeed of courseSeed.chapters) {
        const existingChapter = await db
          .select({
            id: chapters.id,
            title: chapters.title,
            contentMd: chapters.contentMd,
            indexStatus: chapters.indexStatus,
            chunkCount: chapters.chunkCount
          })
          .from(chapters)
          .where(and(eq(chapters.courseId, courseId), eq(chapters.slug, chapterSeed.slug)))
          .limit(1);

        const currentChapter = existingChapter[0];
        let chapterId = currentChapter?.id;

        if (!currentChapter) {
          const insertedChapter = await db
            .insert(chapters)
            .values({
              courseId,
              position: chapterSeed.position,
              slug: chapterSeed.slug,
              title: chapterSeed.title,
              contentMd: chapterSeed.contentMd,
              isFreePreview: chapterSeed.isFreePreview,
              indexStatus: 'DRAFT',
              chunkCount: 0
            })
            .returning({ id: chapters.id });

          chapterId = insertedChapter[0]?.id;
        } else {
          const contentChanged =
            currentChapter.contentMd !== chapterSeed.contentMd ||
            currentChapter.title !== chapterSeed.title;

          await db
            .update(chapters)
            .set({
              position: chapterSeed.position,
              title: chapterSeed.title,
              contentMd: chapterSeed.contentMd,
              isFreePreview: chapterSeed.isFreePreview,
              indexStatus: contentChanged ? 'DRAFT' : currentChapter.indexStatus,
              chunkCount: contentChanged ? 0 : currentChapter.chunkCount,
              updatedAt: new Date()
            })
            .where(eq(chapters.id, currentChapter.id));
        }

        if (!firstChapterId && courseId === firstCourseId && chapterId) {
          firstChapterId = chapterId;
        }
      }
    }

    if (firstCourseId) {
      await db
        .insert(enrollments)
        .values({
          userId: studentId,
          courseId: firstCourseId,
          status: 'ACTIVE'
        })
        .onConflictDoNothing();
    }

    if (firstChapterId) {
      await db
        .insert(chapterProgress)
        .values({
          userId: studentId,
          chapterId: firstChapterId,
          isCompleted: true,
          quizScore: 100
        })
        .onConflictDoNothing();
    }

    process.stdout.write(
      'Seed completed successfully. Run `pnpm db:index` to index draft chapters for AI Tutor retrieval.\n'
    );
  } finally {
    await pool.end();
  }
}

seedDatabase().catch((error: unknown) => {
  process.stderr.write(`Seed failed: ${String(error)}\n`);
  process.exit(1);
});
