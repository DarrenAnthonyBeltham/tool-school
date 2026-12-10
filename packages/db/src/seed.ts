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
  courseLabs,
  courseReviews,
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

    const alumniId = await upsertSeedUser(db, {
      email: 'alumni@toolschool.dev',
      name: 'Sinta Larasati',
      role: 'STUDENT',
      planTier: 'PRO',
      password: 'Password123!'
    });

    const seedCourses = [
      {
        slug: 'production-api-starter-kit-free-bootcamp',
        title: 'Build & Ship a Production REST API in 60 Minutes (Free Lab)',
        summary:
          'Free hands-on starter course: build a typed REST API with Zod validation, structured error envelopes, idempotent mutations, health probes, and automated smoke tests—plus earn a verifiable Tool School certificate.',
        category: COURSE_CATEGORIES[2],
        level: 'BEGINNER' as const,
        priceIdr: 0,
        status: 'PUBLISHED' as const,
        chapters: [
          {
            position: 1,
            slug: 'typed-request-validation-and-error-envelopes',
            title: 'Typed Request Validation & Structured Error Envelopes',
            isFreePreview: true,
            contentMd:
              '# Typed Request Validation & Structured Error Envelopes\n\nProduction APIs fail loudly at the boundary and never leak raw stack traces to clients. Validate every request body and query string with Zod schemas before touching your database, and map failures to a consistent `{ error: { code, message, requestId } }` JSON contract.\n\n## Core Boundary Rules\n\n- Parse untrusted JSON with `safeParse` and return HTTP `400` with `fieldErrors`.\n- Attach a unique `X-Request-Id` header on every request so support tickets correlate directly with structured logs.\n- Distinguish client errors (`4xx`) from server faults (`5xx`) in alerting pipelines.'
          },
          {
            position: 2,
            slug: 'idempotent-write-endpoints-and-health-probes',
            title: 'Idempotent Write Endpoints & Dependency Health Probes',
            isFreePreview: true,
            contentMd:
              '# Idempotent Write Endpoints & Dependency Health Probes\n\nMobile networks and reverse proxies retry POST requests whenever timeouts occur. Protect mutating endpoints with unique idempotency keys or database unique constraints so duplicate deliveries produce the exact same state without double-charging or duplicate rows.\n\n## Readiness vs. Liveness\n\n- `/health` verifies the HTTP process is alive in under 5ms.\n- `/ready` checks database connectivity and critical downstream queues before a load balancer routes live traffic.'
          },
          {
            position: 3,
            slug: 'automated-smoke-tests-and-release-checklist',
            title: 'Automated Smoke Tests & Production Release Checklist',
            isFreePreview: true,
            contentMd:
              '# Automated Smoke Tests & Production Release Checklist\n\nBefore every deploy, run contract tests against your Hono or Express app instance covering health checks, 404 envelopes, auth rejection (`401`), and malformed payload rejection (`400`). Pair that with zero-downtime SQL migrations using `IF NOT EXISTS` guards and additive column changes.'
          }
        ],
        labs: [
          {
            position: 1,
            slug: 'build-production-health-and-idempotent-api',
            title: 'Ship a Typed Health & Idempotent Order API',
            summary:
              'Implement a runnable REST service with Zod validation, X-Request-Id tracing, an idempotent POST endpoint, and 4 automated integration tests.',
            estimatedMinutes: 45,
            starterRepoUrl: 'https://github.com/honojs/starter',
            deliverableChecklist: [
              'Return consistent { error: { code, message, requestId } } JSON for 400 and 404 responses',
              'Attach X-Request-Id to every response header and structured log entry',
              'Implement an idempotent POST write endpoint backed by a unique key check',
              'Include automated Vitest contract tests covering 200, 400, 401, and 404 paths'
            ],
            instructionsMd:
              '## Lab Objective\n\nBuild and publish a compact, production-grade REST API repository demonstrating strict boundary validation, deterministic error envelopes, and idempotent writes.\n\n## Step-by-Step Requirements\n\n1. Create a Hono or Express TypeScript service with `/health`, `/ready`, and `POST /api/items`.\n2. Validate `POST /api/items` using Zod and reject invalid payloads with HTTP `400` and `fieldErrors`.\n3. Require an `Idempotency-Key` header on `POST /api/items` so replaying the same key returns the original resource instead of creating duplicates.\n4. Add automated tests verifying all status codes and push your repository to GitHub.'
          }
        ]
      },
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
        ],
        labs: [
          {
            position: 1,
            slug: 'tenant-isolated-pgvector-retrieval-bench',
            title: 'Build a Tenant-Isolated pgvector Retrieval Pipeline',
            summary:
              'Implement heading-aware Markdown chunking, store 1536-dim vectors with an HNSW index, and capture EXPLAIN ANALYZE latency benchmarks.',
            estimatedMinutes: 75,
            starterRepoUrl: 'https://github.com/pgvector/pgvector',
            deliverableChecklist: [
              'Split Markdown documents along heading boundaries with configurable overlap',
              'Create a PostgreSQL HNSW vector_cosine_ops index filtered by tenant/course ID',
              'Return inline source citations with similarity scores above threshold',
              'Include an EXPLAIN (ANALYZE, BUFFERS) benchmark note in your README'
            ],
            instructionsMd:
              '## Lab Objective\n\nStand up a multi-tenant pgvector retrieval module that guarantees zero cross-tenant leakage and sub-25ms retrieval latency.\n\n## Implementation Steps\n\n1. Create a `chunks` table with `tenant_id`, `metadata_json`, and `embedding vector(1536)`.\n2. Build a heading-aware chunker that preserves Markdown code blocks.\n3. Verify that queries scoped to `tenant_id = $1` never return documents from another tenant.\n4. Run `EXPLAIN (ANALYZE, BUFFERS)` on 10k rows and document your index scan latency in the repository README.'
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
        ],
        labs: [
          {
            position: 1,
            slug: 'hmac-webhook-and-acid-ledger-lab',
            title: 'Implement an HMAC-Verified Webhook & ACID Ledger',
            summary:
              'Wire a shared Zod schema package to a Hono webhook handler that verifies SHA-256/SHA-512 signatures and deduplicates retries in one transaction.',
            estimatedMinutes: 60,
            starterRepoUrl: 'https://github.com/vercel/turbo',
            deliverableChecklist: [
              'Share Zod request/response contracts across web and api workspace packages',
              'Verify raw-body HMAC signatures with timing-safe comparison before JSON parsing',
              'Deduplicate retried webhook deliveries using a unique event_id constraint',
              'Write unit tests verifying both valid settlement and tampered signature rejection (401)'
            ],
            instructionsMd:
              '## Lab Objective\n\nBuild an idempotent payment webhook receiver inside a pnpm TypeScript monorepo.\n\n## Steps\n\n1. Define shared order and webhook Zod schemas in `packages/shared`.\n2. Implement timing-safe HMAC verification in `apps/api`.\n3. Wrap event deduplication, order settlement, and payout ledger entry in a single Drizzle transaction.\n4. Add Vitest coverage proving duplicate replays are ignored safely.'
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
        ],
        labs: [
          {
            position: 1,
            slug: 'atomic-redis-sliding-window-limiter-lab',
            title: 'Build an Atomic Redis Sliding-Window Rate Limiter',
            summary:
              'Write an atomic Lua sliding-window limiter with X-RateLimit headers, burst load tests, and a written architecture trade-off memo.',
            estimatedMinutes: 50,
            starterRepoUrl: null,
            deliverableChecklist: [
              'Implement an atomic Redis Lua sorted-set sliding-window limiter',
              'Return X-RateLimit-Limit, X-RateLimit-Remaining, and X-RateLimit-Reset headers',
              'Prove boundary burst protection with an automated concurrent test',
              'Include a 1-page architecture trade-off note comparing token bucket vs sliding window'
            ],
            instructionsMd:
              '## Lab Objective\n\nImplement and benchmark a production-ready sliding-window rate limiter suitable for Staff System Design reviews.\n\n## Deliverables\n\n1. Atomic Lua script executing `ZREMRANGEBYSCORE`, `ZCARD`, `ZADD`, and `PEXPIRE`.\n2. HTTP middleware emitting standard rate-limit headers.\n3. Automated test verifying recovery after window expiration.'
          }
        ]
      }
    ];

    const courseIdBySlug = new Map<string, string>();
    let firstPaidCourseId: string | undefined;
    let firstPaidChapterId: string | undefined;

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
      courseIdBySlug.set(courseSeed.slug, courseId);

      if (!firstPaidCourseId && courseSeed.priceIdr > 0) {
        firstPaidCourseId = courseId;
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

        if (!firstPaidChapterId && courseId === firstPaidCourseId && chapterId) {
          firstPaidChapterId = chapterId;
        }
      }

      for (const labSeed of courseSeed.labs) {
        await db
          .insert(courseLabs)
          .values({
            courseId,
            chapterId: null,
            position: labSeed.position,
            slug: labSeed.slug,
            title: labSeed.title,
            summary: labSeed.summary,
            instructionsMd: labSeed.instructionsMd,
            starterRepoUrl: labSeed.starterRepoUrl,
            deliverableChecklist: labSeed.deliverableChecklist,
            estimatedMinutes: labSeed.estimatedMinutes
          })
          .onConflictDoUpdate({
            target: [courseLabs.courseId, courseLabs.slug],
            set: {
              position: labSeed.position,
              title: labSeed.title,
              summary: labSeed.summary,
              instructionsMd: labSeed.instructionsMd,
              starterRepoUrl: labSeed.starterRepoUrl,
              deliverableChecklist: labSeed.deliverableChecklist,
              estimatedMinutes: labSeed.estimatedMinutes,
              updatedAt: new Date()
            }
          });
      }
    }

    const freeCourseId = courseIdBySlug.get('production-api-starter-kit-free-bootcamp');
    const ragCourseId = courseIdBySlug.get('production-rag-systems-with-pgvector');
    const monorepoCourseId = courseIdBySlug.get('typescript-monorepo-playbook-turborepo-hono');

    const enrollmentPairs: Array<{ userId: string; courseId: string }> = [];
    if (ragCourseId) {
      enrollmentPairs.push({ userId: studentId, courseId: ragCourseId });
      enrollmentPairs.push({ userId: alumniId, courseId: ragCourseId });
    }
    if (freeCourseId) {
      enrollmentPairs.push({ userId: alumniId, courseId: freeCourseId });
    }
    if (monorepoCourseId) {
      enrollmentPairs.push({ userId: alumniId, courseId: monorepoCourseId });
    }

    for (const pair of enrollmentPairs) {
      await db
        .insert(enrollments)
        .values({
          userId: pair.userId,
          courseId: pair.courseId,
          status: 'ACTIVE'
        })
        .onConflictDoNothing();
    }

    if (firstPaidChapterId) {
      await db
        .insert(chapterProgress)
        .values({
          userId: studentId,
          chapterId: firstPaidChapterId,
          isCompleted: true,
          quizScore: 100
        })
        .onConflictDoNothing();
    }

    const seededReviews: Array<{
      userId: string;
      courseId: string | undefined;
      rating: number;
      headline: string;
      body: string;
    }> = [
      {
        userId: alumniId,
        courseId: ragCourseId,
        rating: 5,
        headline: 'Saved us weeks of trial and error on pgvector HNSW tuning',
        body: 'The hands-on tenant isolation lab and EXPLAIN ANALYZE checklist translated directly into our production Postgres cluster. Way more practical than generic RAG tutorials.'
      },
      {
        userId: studentId,
        courseId: ragCourseId,
        rating: 5,
        headline: 'Clear mental models and concrete trade-offs',
        body: 'Loved how every chapter ties architecture choices to real database invariants instead of hand-waving. The inline chapter citations made reviewing super fast.'
      },
      {
        userId: alumniId,
        courseId: freeCourseId,
        rating: 5,
        headline: 'Best 60-minute free backend lab I have taken',
        body: 'Shipped the idempotent API lab in one evening and immediately adopted the error envelope pattern at work. Great preview of the Tool School teaching style.'
      },
      {
        userId: alumniId,
        courseId: monorepoCourseId,
        rating: 5,
        headline: 'Finally a clean blueprint for Next.js + Hono + pnpm workspaces',
        body: 'The HMAC webhook + ACID payout ledger lab alone was worth the price. Clear workspace boundaries and zero boilerplate fluff.'
      }
    ];

    for (const review of seededReviews) {
      if (!review.courseId) {
        continue;
      }
      await db
        .insert(courseReviews)
        .values({
          userId: review.userId,
          courseId: review.courseId,
          rating: review.rating,
          headline: review.headline,
          body: review.body,
          verifiedEnrollment: true
        })
        .onConflictDoNothing();
    }

    process.stdout.write(
      'Seed completed successfully. Run `pnpm db:index` (or `pnpm db:seed:index`) to index draft chapters for AI Tutor retrieval.\n'
    );
  } finally {
    await pool.end();
  }
}

seedDatabase().catch((error: unknown) => {
  process.stderr.write(`Seed failed: ${String(error)}\n`);
  process.exit(1);
});
