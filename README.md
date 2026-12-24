# Tool School

**A full-stack technical course platform with a course-scoped hybrid RAG AI tutor and verifiable proof-of-skill labs.**

Tool School combines long-form engineering playbooks with retrieval-augmented AI guidance. Learners read structured Markdown chapters, highlight snippets to ask questions grounded exclusively in their enrolled course, take auto-quizzes, ship hands-on deliverable labs for human review, and earn verifiable PDF credentials. Creators publish through a dedicated studio, upload PDFs, review lab submissions, and track revenue. Billing supports one-time course purchases, promo codes, referrals, and AI subscription plans.

---

## Features

- **Public catalog & showcase** — server-rendered listings with category/level/sort/free filters, course detail pages, free previews, canonical slug URLs, and a creator-verified student lab showcase.
- **Learning space** — distraction-free reader, completion tracking, personal Markdown study notes & bookmarks, chapter Q&A discussions, presigned PDF access, and quiz score persistence.
- **Course-scoped AI tutor** — persistent multi-thread chat (`chat_threads` / `chat_messages`), hybrid `pgvector` + PostgreSQL `tsvector` RRF retrieval, clickable chapter citations, text-selection "Ask Tutor" popover, Shiki syntax-highlighted code blocks with copy button, stop/regenerate controls, and thumbs up/down feedback.
- **Typed tool calling & quiz anti-cheat** — session-scoped server tools (`searchCurriculum`, `explainQuizConcept`, Pro-gated `generatePracticeChallenge`, `highlight3DNode`) with active-quiz guards (`quizStatus === 'in_progress'`) preventing answer leakage.
- **Study tools** — chapter Executive Brief summaries, structured auto-quizzes, and plan-gated study modes (`STANDARD`, `ARCHITECT`, `INTERVIEW`).
- **Hands-on labs, reviews & certificates** — project deliverables with a 48-hour creator review SLA, verified course reviews with report moderation, downloadable PDF certificates, and public engineer portfolios (`/u/:userId`).
- **Creator Studio & Admin Ops** — course/chapter/lab CRUD, split Markdown editor with deferred live preview, direct-to-storage PDF uploads, RAG reindexing, analytics, payout ledger, promo codes, and moderation tools.
- **Billing & lifecycle notifications** — course checkout with optional `Idempotency-Key`, atomic promo code redemption, referrals, AI Pro/Max subscriptions, Midtrans & Stripe support, signed PDF invoices, and Email (Resend) / WhatsApp alerts.
- **Production hardening & performance** — Redis sliding-window rate limits with bounded in-memory fallback, PG pool timeouts & error handling, `production` secret validation, Pino secret redaction, HTTP fetch timeouts with exponential backoff & jitter, security headers, `512KB` API body limits, parallel health probes, Sentry integration, route code-splitting (`next/dynamic`), streaming header `Suspense`, and mobile GPU/CSS `content-visibility` optimizations.

---

## Architecture

```mermaid
flowchart LR
    Browser --> Caddy[Caddy Reverse Proxy]
    Caddy --> Web[Next.js 15 Web]
    Caddy -->|/api & /health| API[Hono API]
    Web -->|SSR / INTERNAL_API_URL| API
    API --> PG[(PostgreSQL 16 + pgvector)]
    API --> Redis[(Redis 7 / Valkey)]
    API --> S3[(S3 / MinIO / R2)]
    API --> Queue[BullMQ]
    Queue --> Worker[Background Workers]
    Worker --> PG
    Worker --> S3
    Worker --> AI[OpenRouter]
    API --> AI
    API --> Pay[Midtrans / Stripe]
    Pay -->|signed webhooks| API
```

The project is a strict TypeScript monorepo. `apps/web` never imports the database or AI packages directly; all data access, uploads, billing, and AI streaming pass through `apps/api`.

- Prices are always recalculated server-side; promo redemptions and orders execute atomically inside PostgreSQL transactions.
- Paid chapter access requires a free preview, creator/admin ownership, or an active enrollment.
- Payment webhooks are verified with constant-time HMAC signatures before session middleware and processed idempotently via `webhook_events`.
- Chapter saves enqueue BullMQ indexing jobs (`index-chapter`) with fenced-code-block-aware chunking and `contentHash` deduplication.
- Hybrid retrieval runs `pgvector` HNSW cosine similarity and PostgreSQL `tsvector` GIN full-text search in parallel, fused with Reciprocal Rank Fusion (RRF) and an active-chapter boost — always filtered by `course_id` first.
- Background workers (`apps/api/src/worker.ts`) handle `index-chapter`, `chat-postprocess` (thread titling, rolling summaries, OpenRouter cost reconciliation, monthly spend circuit breaker), `notification-dispatch`, and daily progress/subscription sweeps.
- AI tools use server-verified user and course identifiers, never model-supplied ones.

Core tables include `users`, `sessions`, `accounts`, `verifications`, `courses`, `chapters`, `chapter_chunks` (1536-dim `vector` HNSW + generated `tsvector` GIN), `chapter_notes`, `chapter_discussions`, `enrollments`, `chapter_progress`, `course_labs`, `lab_submissions`, `course_reviews`, `review_reports`, `certificates`, `chat_threads`, `chat_messages`, `orders`, `creator_payout_ledger`, `promo_codes`, `webhook_events`, `ai_usage_logs`, `notification_preferences`, `notification_logs`, and `analytics_events`.

---

## Tech stack

| Area | Technology |
|---|---|
| Monorepo | pnpm workspaces, Turborepo, strict TypeScript |
| Web | Next.js 15 App Router, React 19, Tailwind CSS 4, TanStack Query, Shiki |
| API | Hono on Node.js 24, PDFKit |
| Auth | Better Auth with Drizzle adapter |
| Database | PostgreSQL 16, `pgvector` + `tsvector` hybrid search, Drizzle ORM |
| Cache and queues | Redis 7 / Valkey, ioredis, BullMQ |
| Storage | S3-compatible storage: MinIO locally, R2/S3 in production |
| AI | Vercel AI SDK, OpenRouter, typed tool calling, structured output, eval harness |
| Payments | Midtrans Snap, Stripe Checkout |
| Notifications | Resend (Email), Fonnte / WhatsApp Cloud API |
| Observability | Pino (with secret redaction), Sentry, request IDs, parallel health probes |
| Testing | Vitest, Playwright |
| Deployment | Docker Compose (resource/log limits), Caddy (auto TLS + SSE flush), GitHub Actions CI |

---

## Repository layout

```text
apps/
├── web/        Next.js catalog, learning space, studio, billing, showcase, portfolios, auth
└── api/        Hono REST/streaming API and BullMQ background workers

packages/
├── shared/     Enums, Zod contracts (incl. chat/stream events), RBAC, plan math, errors
├── db/         Drizzle schema, migrations (0000–0010), seed, benchmarks
├── ui/         Accessible shared UI primitives
└── ai/         Chunker, embeddings, hybrid RRF retriever, prompts, tools, 26-case eval suite

e2e/            Playwright smoke tests
docker/         API and web Dockerfiles, PostgreSQL init
Caddyfile       Reverse proxy with SSE streaming flush, timeouts, and security headers
ARCHITECTURE.md Deeper architecture notes
chatbot.md      AI tutor specification and milestone checklist
```

---