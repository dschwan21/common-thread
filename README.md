# Common Thread v1

> **Claude version:** on this branch, `apps/hub` is a smaller, reading-first take on Common Thread: a hub as your home page, a door for each rabbit hole, and a path through the sources with your notes in between. See [apps/hub/README.md](./apps/hub/README.md). Run it with `npm run dev:hub`.

Primary-source research hubs, timelines, word-level comparisons, and guaranteed right of reply.

See [SPEC.md](./SPEC.md) for the full product and technical specification and [OPEN_QUESTIONS.md](./OPEN_QUESTIONS.md) for resolved v1 decisions and v2 roadmap questions.

---

## Runtime & Environment Setup

This workspace targets **Node.js 20 LTS (`v20.19.4`)** and **npm 10 (`10.8.2`)** (pinned in `.nvmrc`).

On this machine, Node `v20.19.4` is installed via `nvm` at `/Users/derek/.nvm/versions/node/v20.19.4/bin`. Prepend it to `PATH` (or run `nvm use`) before running any `node`/`npm` command:

```bash
export PATH="/Users/derek/.nvm/versions/node/v20.19.4/bin:$PATH"
# or: nvm use
node -v   # v20.19.4
npm -v    # 10.8.2
```

### Database Strategy (Dual-Mode)

1. **Zero-Setup Embedded Local Dev Mode (default when `DATABASE_URL` is unset)**:
   - Uses `FileBackedRepository` / `InMemoryRepository` from `@common-thread/schema`, automatically seeded with the **Housing policy** hub dataset from `@common-thread/fixtures`.
   - Persists mutations atomically to `.data/common-thread-dev.json` with full visibility/RLS checks, cycle detection, immutable `entry_versions`, and fair-use enforcement.
   - Runs the API, Next.js web app, and Playwright E2E suite locally without Docker.

2. **Live PostgreSQL 16 + `pgvector` Mode (when `DATABASE_URL` is set)**:
   - Complete SQL migrations with `pgvector`, full-text `tsvector` GIN indexes, cycle-prevention triggers, immutable `entry_versions` triggers, and full Row-Level Security (RLS) policies live in `packages/schema/migrations/`.
   - Apply migrations:
     ```bash
     DATABASE_URL=postgres://user:pass@localhost:5432/common_thread npm run db:migrate
     ```

---

## Quick Start (Copy-Paste)

### 1. Install Dependencies
```bash
export PATH="/Users/derek/.nvm/versions/node/v20.19.4/bin:$PATH"
npm install
```

### 2. Run API (`http://localhost:4000`) & Web App (`http://localhost:3000`)

In Terminal 1 (API server on port `4000`):
```bash
export PATH="/Users/derek/.nvm/versions/node/v20.19.4/bin:$PATH"
npm run dev:api
```

In Terminal 2 (Next.js web app on port `3000`):
```bash
export PATH="/Users/derek/.nvm/versions/node/v20.19.4/bin:$PATH"
npm run dev:web
```

Open `http://localhost:3000` in your browser. Use the header **Sign in / Dev Account Switcher** to switch between seeded accounts (`maya` owner, `contributor`/`jordan` editor, `elena` Policy Desk responder, `sam` Free-plan reader) with one click.

### 3. Typecheck, Unit/Contract Tests, Production Build & Playwright E2E

```bash
export PATH="/Users/derek/.nvm/versions/node/v20.19.4/bin:$PATH"

# Typecheck all 12 workspaces
npm run typecheck

# Run all 130 Vitest unit & API contract tests
npm test

# Production Next.js build
npm run build -w @common-thread/web

# Run full Playwright E2E acceptance suite (A1–L1 across Desktop 1440x900 & Phone 390x844)
# Automatically boots isolated API (:4000) and production Web (:3000)
npm run test:e2e
```

---

## Workspace Layout

```text
apps/
  api/          Fastify 4 `/v1` REST API server (@common-thread/api)
  web/          Next.js 14 App Router frontend (@common-thread/web)
  worker/       Background job queue & worker (index, transcribe, audio, notify) (@common-thread/worker)
packages/
  schema/       Zod schemas, TS types, Postgres 16 + pgvector + RLS SQL migrations, repository & typed client (@common-thread/schema)
  fixtures/     Seeded "Housing policy" dataset & 300-node stress generator (@common-thread/fixtures)
  diff/         Zero-dependency word-level LCS diff & elapsed time formatter (@common-thread/diff)
  ui/           Design tokens (Three Voices, 6 Subject colors, dark/light surfaces), message catalog & React primitives (@common-thread/ui)
  graph/        Radial Hub Graph (SVG + Canvas 2D >=150 nodes), Child Hub portals & Index View (@common-thread/graph)
  search/       Hybrid BM25 + semantic RRF search, disagreement classifier & Question Mode pointers (@common-thread/search)
  audio/        Multi-voice audio script builder, playable WAV synthesis & granular chunk cache (@common-thread/audio)
  providers/    Pluggable Transcription, URL extraction, Book-Photo OCR, Storage, Email & Billing providers (@common-thread/providers)
e2e/            Playwright end-to-end acceptance suite A1–L1 (@common-thread/e2e)
scripts/        Migration (`migrate.mjs`) & local seed (`seed.ts`) helpers
```
