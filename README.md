# Tool School

**A full-stack technical course platform with a course-scoped AI tutor.**

Tool School combines long-form engineering courses with retrieval-augmented AI guidance. Learners read structured Markdown chapters, ask questions grounded exclusively in their enrolled course, generate quizzes and summaries, and track progress. Creators publish through a dedicated studio, upload PDFs, monitor indexing, and review revenue. Billing supports one-time course purchases and AI subscription plans.

> This README documents the project without publishing demo credentials, production secrets, or private environment values.

---

## Features

- **Public catalog** — server-rendered listings, course detail pages, free previews, and canonical slug-based URLs.
- **Learning space** — distraction-free reader, completion tracking, presigned PDF access, and quiz score persistence.
- **Course-scoped AI tutor** — answers retrieve only from the active course, with clickable chapter citations.
- **Study tools** — chapter summaries, structured auto-quizzes, and plan-gated study modes.
- **Creator Studio** — course/chapter management, Markdown editing, direct-to-storage PDF uploads, reindexing, and analytics.
- **Billing** — course checkout, AI Pro/Max subscriptions, Midtrans and Stripe support, invoices, and creator payouts.
- **Authentication and RBAC** — Better Auth sessions with `STUDENT`, `CREATOR`, and `ADMIN` roles.
- **Production plumbing** — Redis rate limits, async indexing, structured logs, health probes, and Sentry integration.

---

## Architecture

```mermaid
flowchart LR
    Browser --> Web[Next.js 15 Web]
    Web -->|/api proxy| API[Hono API]
    API --> PG[(PostgreSQL + pgvector)]
    API --> Redis[(Redis 7)]
    API --> S3[(S3 / MinIO / R2)]
    API --> Queue[BullMQ]
    Queue --> Worker[RAG Worker]
    Worker --> PG
    Worker --> S3
    Worker --> AI[OpenRouter]
    API --> AI
    API --> Pay[Midtrans / Stripe]
    Pay -->|signed webhooks| API
```

The project is a strict TypeScript monorepo. `apps/web` never imports the database or AI packages directly; all data access, uploads, billing, and AI streaming pass through `apps/api`.

- Prices are always recalculated server-side.
- Paid chapter access requires a free preview, creator/admin ownership, or an active enrollment.
- Payment webhooks are verified before session middleware and processed in one ACID transaction.
- Chapter saves enqueue background indexing and return immediately.
- Vector retrieval filters by course ID before similarity ranking.
- AI tools use server-verified user and course identifiers, never model-supplied ones.

Core tables cover users and auth records, courses, chapters, chapter chunks, enrollments, progress, orders, creator payouts, webhook events, and AI usage logs. Chunk embeddings use 1536 dimensions with an HNSW cosine index.

---

## Tech stack

| Area | Technology |
|---|---|
| Monorepo | pnpm workspaces, Turborepo, strict TypeScript |
| Web | Next.js 15 App Router, React 19, Tailwind CSS 4 |
| API | Hono on Node.js |
| Auth | Better Auth with Drizzle adapter |
| Database | PostgreSQL 16, `pgvector`, Drizzle ORM |
| Cache and queues | Redis 7, ioredis, BullMQ |
| Storage | S3-compatible storage: MinIO locally, R2/S3 in production |
| AI | Vercel AI SDK, OpenRouter, tool calling, structured output |
| Payments | Midtrans Snap, Stripe Checkout |
| Observability | Pino, Sentry, request IDs, health probes |
| Testing | Vitest, Playwright |
| Deployment | Docker Compose, Caddy, Next.js standalone output |

---

## Repository layout

```text
apps/
├── web/        Next.js catalog, learning space, studio, billing, auth
└── api/        Hono REST/streaming API and BullMQ RAG worker

packages/
├── shared/     Enums, Zod contracts, RBAC, plan math, errors
├── db/         Drizzle schema, migrations, seed, benchmarks
├── ui/         Accessible shared UI primitives
└── ai/         Chunking, embeddings, retrieval, prompts, tools, evals

e2e/            Playwright smoke tests
docker/         API and web Dockerfiles, PostgreSQL init
ARCHITECTURE.md Deeper architecture notes
```

---

## Getting started

**Prerequisites:** Node.js 24+, pnpm 12.25.1, Docker Desktop, and optionally an OpenRouter key and Midtrans/Stripe sandbox credentials.

```bash
git clone <repository-url>
cd tool-school
pnpm install

# macOS / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

Set at least the following in `.env`:

```dotenv
DATABASE_URL=postgresql://<db-user>:<db-password>@localhost:5432/<db-name>
REDIS_URL=redis://localhost:6379
BETTER_AUTH_SECRET=<generate-a-strong-random-secret>
REVALIDATE_SECRET=<generate-a-strong-random-secret>
S3_ENDPOINT=http://localhost:9000
S3_FORCE_PATH_STYLE=true
```

Use the local credentials defined in `docker-compose.yml`. Never commit `.env`.

```bash
docker compose up -d   # PostgreSQL, Redis, MinIO, bucket initialization
pnpm db:setup          # migrations, local seed, chapter indexing
```

The seed script is guarded and will not run in production unless `ALLOW_DEMO_SEED=true`. Demo credentials are intentionally not documented here; use the local seed fixtures or register a new account.

```bash
pnpm dev      # Terminal 1: web and API
pnpm worker   # Terminal 2: RAG indexing worker
```

Set `EMBED_WORKER=true` to run the worker inside the API process instead.

| Service | URL |
|---|---|
| Web | `http://localhost:3000` |
| API | `http://localhost:4000` |
| Health | `http://localhost:4000/health` |
| MinIO console | `http://localhost:9001` |

Without a real `OPENROUTER_API_KEY`, the AI package uses deterministic local fallbacks for embeddings and tutor responses.

---

## Configuration

The API validates environment variables with Zod at startup. See `.env.example` for the complete template.

| Group | Variables |
|---|---|
| Runtime | `NODE_ENV`, `API_PORT`, `APP_DOMAIN`, `LOG_LEVEL` |
| URLs | `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_API_URL`, `INTERNAL_API_URL` |
| Database | `DATABASE_URL` |
| Redis | `REDIS_URL` |
| Auth | `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, optional Google OAuth keys |
| Revalidation | `REVALIDATE_SECRET` |
| Storage | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` |
| AI | `OPENROUTER_API_KEY`, model names, message/quiz limits, rate limits |
| Payments | `PAYMENT_PROVIDER`, `MIDTRANS_*`, `STRIPE_*`, plan prices, `PLATFORM_FEE_PERCENT` |
| Observability | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ENVIRONMENT` |
| Operations | `ALLOW_DEMO_SEED`, `EMBED_WORKER` |

Generate secrets locally or inject them through your deployment platform. Never commit real keys, tokens, or passwords.

---

## Scripts

| Script | Description |
|---|---|
| `pnpm dev` | Start web and API development servers |
| `pnpm build` | Build all workspaces |
| `pnpm typecheck` | Run strict TypeScript checks |
| `pnpm test` | Run Vitest unit and API integration tests |
| `pnpm test:e2e` | Run Playwright end-to-end tests |
| `pnpm worker` | Start the standalone RAG worker |
| `pnpm db:generate` / `db:migrate` / `db:seed` | Manage database schema and local data |
| `pnpm db:index` / `db:setup` | Index chapters or run the full local setup |
| `pnpm db:benchmark` | Run database query benchmarks |
| `pnpm ai:evals` | Run the AI evaluation harness |

---

## API overview

| Area | Routes |
|---|---|
| Health | `GET /health`, `GET /health/ready`, `GET /api/me` |
| Auth | `/api/auth/*` |
| Catalog | `GET /api/courses`, `/api/courses/:slug`, chapter preview endpoints |
| Learning | `/api/learn/:courseSlug`, progress updates, presigned PDF URLs |
| Studio | Course/chapter CRUD under `/api/studio/courses`, reorder, reindex, upload URLs, analytics |
| Billing | `/api/checkout`, plans, overview, subscription changes, order verification, PDF invoices |
| AI | `POST /api/ai/tutor`, `/api/ai/quiz`, `/api/ai/summary` |
| Webhooks | `POST /api/webhooks/payment` |

---

## AI plans

| Capability | Starter | Builder Pro | Staff Max |
|---|---|---|---|
| Monthly tutor messages | 20 | 500 | 2,500 |
| Auto quizzes | 3 / month | Unlimited | Unlimited |
| RAG context depth | 4 chunks | 7 chunks | 10 chunks |
| Rate limit | 10 req/min | 20 req/min | 30 req/min |
| Study modes | Standard | + Architect | + Interview |
| Quiz difficulties | Standard | + Applied | + Interview |
| Chapter summaries / exports | — | Summaries | Summaries + exports |
| Priority model | — | — | Yes |

Defaults are configurable. Subscription amounts are always resolved server-side.

---

## Security and quality

- Keep `.env` out of version control and rotate all credentials before production.
- Keep `ALLOW_DEMO_SEED` disabled in production; demo data is for local development only.
- Payment webhooks use constant-time signature verification, replay protection, and event deduplication.
- Order, enrollment, plan, and payout updates occur in a single PostgreSQL transaction.
- AI retrieval is strictly course-scoped, and tool arguments are bound to the session.
- Sessions use `HttpOnly`, `SameSite=Lax` cookies; CORS is restricted to the configured origin.
- API payloads use shared Zod schemas, and rendered Markdown is sanitized.
- AI endpoints are protected by Redis rate limits and monthly usage quotas.

```bash
pnpm typecheck && pnpm test && pnpm test:e2e && pnpm ai:evals
```

The CI workflow typechecks, migrates and seeds the database, runs Vitest, builds the web bundle, runs AI evals, and executes Playwright against live API and web servers.

---

## Deployment

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

Services include Caddy, Next.js web, Hono API, the RAG worker, PostgreSQL with `pgvector`, Redis, and MinIO-compatible storage. Caddy terminates TLS and routes `/api/*` and `/health*` to the API; all other paths go to the web app.

Before going live: provide production secrets, set the public URLs and domain, point storage at your production bucket, run migrations, configure payment webhooks, verify `/health/ready`, and keep demo seeding disabled.

---
