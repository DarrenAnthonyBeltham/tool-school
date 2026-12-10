# Tool School Architecture

Tool School is a full-stack technical course & AI-guided learning SaaS built as a strict TypeScript monorepo (`pnpm` workspaces + Turborepo).

## 1. Monorepo Boundaries

| Workspace | Responsibility | Key Dependencies |
|---|---|---|
| `packages/shared` | Pure domain enums, Zod contracts, RBAC predicates, 10%/90% fee math, error classes | `zod` |
| `packages/db` | Drizzle ORM PostgreSQL 16 + `pgvector` schema, migrations, deterministic seed, `EXPLAIN ANALYZE` benchmarks | `drizzle-orm`, `pg` |
| `packages/ui` | Shared accessible editorial UI primitives (Dialog, Select, Tabs, Switch, Progress, Badge, Button, Card) | `@radix-ui/*`, `lucide-react`, `tailwind-merge` |
| `packages/ai` | OpenRouter provider wrapper, structure-aware Markdown/PDF chunker, 1536-dim embeddings, tenant-scoped `pgvector` retriever, SQL Tool Calling, Structured Output Auto-Quiz, AI Evals CLI | `ai`, `@openrouter/ai-sdk-provider`, `pdf-parse` |
| `apps/api` | Hono REST & streaming API server (`src/index.ts`) and standalone BullMQ RAG ingestion worker (`src/worker.ts`) | `hono`, `better-auth`, `bullmq`, `ioredis`, `pdfkit`, `pino`, `@sentry/node` |
| `apps/web` | Next.js 15 App Router frontend (SSR/ISR public catalog, Creator Studio, Learning Space, Customer Portal) | `next`, `react`, `@ai-sdk/react`, `react-markdown`, `rehype-sanitize`, `@sentry/browser` |

Rule of isolation: `apps/web` never imports `packages/db` or `packages/ai`. All database reads, mutations, uploads, billing operations, and AI streams pass through `apps/api`.

## 2. Canonical URL & Routing Strategy

* **Next.js (`apps/web/next.config.ts`)**: `trailingSlash: false` enforces HTTP `308` redirects from trailing slashes to canonical paths.
* **Hono (`apps/api/src/app.ts`)**: `strict: false` accepts API paths with or without trailing slashes across all HTTP methods so webhooks and POST payloads never lose bodies to redirects.
* **Slug-first web routes**:
  * Public Catalog & Course Detail: `/courses` and `/courses/[slug]`
  * My Learning Hub & Nested Reader: `/learn` and `/learn/[courseSlug]/[chapterSlug]` (bare `/learn/[courseSlug]` and legacy `?chapter=` links redirect cleanly)
  * Creator Studio Editor: `/studio` and `/studio/courses/[courseSlug]` (legacy UUID URLs redirect automatically to the course slug)
  * Billing & Course Checkout: `/billing` and `/billing/checkout/[courseSlug]`

## 3. Authentication, Authorization & Data Integrity

* **Better Auth (`apps/api/src/lib/auth.ts`)**: Backed by PostgreSQL via `@better-auth/drizzle-adapter`, issuing `HttpOnly`, `SameSite=Lax` cookies.
* **RBAC (`packages/shared/src/rbac.ts`)**:
  * `STUDENT`, `CREATOR`, `ADMIN` roles enforced via `requireAuth` and `requireRole` middleware.
  * Creators can only manage courses where `course.creatorId === user.id` (or `ADMIN`).
  * Reading paid chapters requires `isFreePreview === true`, ownership (`CREATOR`/`ADMIN`), or an `ACTIVE` enrollment verified via Redis cache-aside (`ts:enrollment:{userId}:{courseId}`, 5-minute TTL) backed by PostgreSQL.
* **Direct-to-Storage Uploads**: Creator PDF uploads request a 5-minute S3/MinIO Presigned PUT URL (`POST /api/studio/courses/:courseRef/chapters/:chapterId/upload-url`), streaming binaries directly from the browser to object storage without buffering inside Node.js.

## 4. Payments, HMAC Webhooks & ACID Accounting

1. `POST /api/checkout` computes prices strictly server-side from `courses.price_idr` or `AI_PRO_PRICE_IDR`, applies deterministic integer fee splitting (`10%` `platform_fee_idr`, `90%` `creator_net_idr`), inserts a `PENDING` order, and returns a Midtrans Snap or Stripe Checkout session URL.
2. `POST /api/webhooks/payment` is mounted before session middleware and verifies raw-body signatures using constant-time `timingSafeEqual` (Midtrans SHA-512 or Stripe `Stripe-Signature` HMAC-SHA256 with 5-minute replay tolerance). Invalid signatures return HTTP `401 PAYMENT_SIGNATURE_INVALID`.
3. Valid events execute inside one PostgreSQL ACID transaction:
   * Deduplicate via `webhook_events.event_id` unique constraint.
   * Transition `orders.status` to `PAID` and set `paid_at`.
   * Upsert `enrollments` (`ACTIVE`) and insert `creator_payout_ledger` (for `COURSE_PURCHASE`) or upgrade `users.plan_tier = 'PRO'` (for `AI_PRO_SUBSCRIPTION`).
4. Post-commit, `invalidateUserBillingCaches` purges Redis keys for enrollment, plan tier, and monthly quota.
5. `GET /api/billing/orders/:orderId/invoice` streams an on-demand `pdfkit` PDF invoice strictly to the order owner or `ADMIN`.

## 5. Asynchronous RAG Pipeline & AI Safety

* **Ingestion (`apps/api/src/worker.ts`)**: Chapter saves and PDF attachments set `chapters.index_status = 'INDEXING'` and return HTTP `202 Accepted` immediately. A BullMQ worker (`index-chapter` queue, 4 retries with exponential backoff) fetches any attached PDF from S3/MinIO, chunks Markdown + PDF text (~2,400 chars / 400-char overlap) with heading/page metadata, generates 1536-dim embeddings, atomically replaces `chapter_chunks` in a transaction, marks `READY`, and triggers Next.js `revalidateTag`.
* **Strict Course Isolation (`packages/ai/src/retriever.ts`)**: Every vector query filters `WHERE cc.course_id = $courseId::uuid` before ranking with the HNSW cosine index (`chapter_chunks_embedding_hnsw_idx`). Cross-course context leakage is structurally impossible.
* **Authenticated Tool Calling (`packages/ai/src/tools.ts`)**: `getStudentProgress` and `getChapterOutline` are bound to the server-verified `userId` and `courseId` from session middleware—never LLM-supplied arguments.
* **Rate Limiting & Quota Metering (`apps/api/src/lib/rate-limit.ts`)**:
  * Per-minute sliding window enforced atomically via Redis Lua (`ZREMRANGEBYSCORE`, `ZCARD`, `ZADD`, `PEXPIRE`) under `ts:rl:ai:{userId}`.
  * Monthly message caps (`20` Free / `500` Pro; unlimited Auto-Quizzes on Pro) metered in `ai_usage_logs` and cached under `ts:quota:{userId}:{YYYY-MM}`.

## 6. Observability & Production Topology

* **Structured Logging**: Pino JSON logs correlated via `X-Request-Id` on every request and background job.
* **Error Tracking**: Sentry (`@sentry/node` on API + Worker, `@sentry/browser` on Next.js error boundaries) auto-enables when `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` are configured.
* **Health Probes**: `GET /health` (liveness) and `GET /health/ready` (PostgreSQL `SELECT 1` + Redis `PING` latency checks).
* **Deployment (`docker-compose.prod.yml`)**: Caddy terminates TLS and proxies `/api/*` and `/health*` to `api:4000` and all UI routes to `web:3000`, backed by PostgreSQL 16 (`pgvector`), Redis 7, MinIO/R2, and the BullMQ `worker` container.

## Production Operations & Database Requirements

* **Minimum PostgreSQL Version (PostgreSQL 12+, Recommended PG 16 + `pgvector`)**: Drizzle migrations `0001`, `0003`, and `0004` execute `ALTER TYPE ... ADD VALUE IF NOT EXISTS` inside migration transactions, which requires PostgreSQL 12 or newer. CI verifies `pnpm db:check` and `pnpm db:migrate` against a clean empty `pgvector/pgvector:pg16` database on every push.
* **Background Worker Deployment & Heartbeat**: Background BullMQ workers handle chapter/lab RAG indexing, notification dispatch retries, daily progress nudge sweeps, and subscription renewal/expiry sweeps.
  * For single-container PaaS deployments (Railway, Render, Fly.io), set `EMBED_WORKER=true` on the API service so all workers run embedded alongside the HTTP server.
  * For split-service deployments (`docker-compose.prod.yml`), run `pnpm worker` as a dedicated service. The worker writes a 90-second Redis heartbeat (`ts:worker:heartbeat`) every 30 seconds, exposed on `/health/ready`. Set `REQUIRE_WORKER_HEARTBEAT=true` to fail API boot if no worker heartbeat is active. If a heartbeat disappears mid-flight, notification enqueueing logs an error and falls back to awaited direct delivery so critical receipts are not silently lost.
* **Email Authentication (Resend) & WhatsApp Templates (Meta Cloud API / Fonnte)**:
  * Configure SPF, DKIM, and DMARC DNS records for your sending domain in Resend before enabling `RESEND_API_KEY` and `EMAIL_FROM`. Every emailed receipt includes a 7-day HMAC-SHA256 signed public PDF invoice link (`/api/billing/invoices/public/:token`) and `List-Unsubscribe` header pointing to `/billing#notifications`.
  * Meta WhatsApp Cloud API requires pre-approved message templates (`WHATSAPP_TEMPLATE_WELCOME`, `WHATSAPP_TEMPLATE_LAB_COMPLETED`, `WHATSAPP_TEMPLATE_CERTIFICATE`, `WHATSAPP_TEMPLATE_NUDGE`) for business-initiated messages outside the 24-hour customer window. If a Meta template send fails, the API logs the exact Meta error body and automatically falls back to Email delivery.
* **Subscription Lifecycle, Refunds & Re-Enrollment Policy**:
  * Paid AI subscriptions (`PRO` / `MAX`) set `users.plan_expires_at` (`+30d` Monthly, `+365d` Annual). The daily `subscription-lifecycle-sweep` job sends renewal reminders 3 days before expiry and downgrades expired accounts back to `FREE` while clearing Redis plan caches.
  * Midtrans (`refund` / `chargeback`) and Stripe (`charge.refunded` / `charge.dispute.created`) webhooks transition orders to `REFUNDED`, revoke course enrollments (`status = 'REVOKED'`), or downgrade subscriptions to `FREE`.
  * Re-enrolling in a previously revoked course reactivates the enrollment with `enrolled_at = now()` while intentionally preserving historical `chapter_progress` and `lab_submissions` so learners keep their prior work.
