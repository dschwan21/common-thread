# Common Thread v1

Primary-source research hubs, timelines, word-level comparisons, and guaranteed right of reply.

See [SPEC.md](./SPEC.md) for the full product and technical specification and [OPEN_QUESTIONS.md](./OPEN_QUESTIONS.md) for resolved v1 decisions and v2 roadmap questions.

---

## Runtime & Environment Setup

This workspace targets **Node.js 20 LTS (`v20.19.4`)** and **npm 10 (`10.8.2`)** (pinned in `.nvmrc`).

On this machine, Node `v20.19.4` is installed via `nvm` at `/Users/derek/.nvm/versions/node/v20.19.4/bin`:

```bash
export PATH="/Users/derek/.nvm/versions/node/v20.19.4/bin:$PATH"
# or: nvm use
node -v   # v20.19.4
npm -v    # 10.8.2
```

### Database Strategy (Dual-Mode)

1. **Zero-Setup Embedded Local Dev Mode (default when `DATABASE_URL` is unset)**:
   - Uses `FileBackedStore` / `InMemoryStore` from `@common-thread/schema`, automatically seeded with the **Housing policy** hub dataset from `@common-thread/fixtures`.
   - Persists mutations atomically to `.data/common-thread-dev.json` (or pure in-memory for tests) with full visibility/RLS checks, cycle detection, immutable `entry_versions`, and fair-use enforcement.
   - Enables running the API, Next.js web app, and Playwright E2E suite locally without Docker.

2. **Live PostgreSQL 16 + `pgvector` Mode (when `DATABASE_URL` is set)**:
   - Complete SQL migrations with `pgvector`, full-text `tsvector` GIN indexes, cycle-prevention triggers, immutable `entry_versions` triggers, and full Row-Level Security (RLS) policies live in `packages/schema/migrations/`.
   - Apply migrations:
     ```bash
     DATABASE_URL=postgres://user:pass@localhost:5432/common_thread npm run db:migrate
     ```

---

## Workspace Layout

```text
apps/
  api/          Fastify v1 REST API server (@common-thread/api)
  web/          Next.js 14 App Router frontend (@common-thread/web)
  worker/       Background job worker (search, audio, capture/OCR) (@common-thread/worker)
packages/
  schema/       Zod schemas, TS types, Postgres 16 + pgvector + RLS SQL migrations, repository & typed client (@common-thread/schema)
  fixtures/     Seeded "Housing policy" dataset & 300-node stress generator (@common-thread/fixtures)
  diff/         Zero-dependency word-level LCS diff & elapsed time formatter (@common-thread/diff)
  ui/           Design tokens (Three Voices, 6 Subject colors, dark/light surfaces) & shared UI primitives (@common-thread/ui)
  graph/        Radial Hub Graph & Line Graph layout engines (@common-thread/graph)
  search/       Hybrid lexical + semantic search & Question Mode pointers (@common-thread/search)
  audio/        Multi-voice audio script builder, chunk timing & caching (@common-thread/audio)
  providers/    Pluggable AI/TTS/OCR/Storage/Email/Billing providers + offline dev mocks (@common-thread/providers)
e2e/            Playwright end-to-end acceptance tests (@common-thread/e2e)
scripts/        Migration & seed helper scripts
```

---

## Common Commands

```bash
# Install dependencies (using Node 20)
export PATH="/Users/derek/.nvm/versions/node/v20.19.4/bin:$PATH"
npm install

# Typecheck all workspaces
npm run typecheck

# Run all workspace unit tests
npm test

# Run specific package tests
npm run test:schema
npm run test:fixtures

# Start local dev servers
npm run dev:api
npm run dev:web
```
