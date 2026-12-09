# Common Thread v1 — Product & Technical Specification

> Working name: **Common Thread**
> Launch wedge: **Public-figure & policy accountability / ongoing beats**

---

## 1. Core Principles

1. **The record is the product.** Every answer, search hit, summary, and Studio response points directly to an `entry`, `passage`, or `note`. The system never invents facts, never synthesizes uncited claims, and always preserves provenance.
2. **Three voices, never blended.**
   - **Source voice** — `Gelasio` serif: verbatim primary-source text, quotes, transcripts, and excerpts.
   - **Author voice** — `Fira Sans`: researcher framing notes, thread summaries, and editorial commentary, always visually distinct from source text.
   - **Reader / Machine voice** — distinct labeled voice (`Fira Mono` / labeled badge): search pointers, Studio answers, automated metadata, reader responses, and reactions.
3. **A page explains itself.**
   - **Color = Subject only.** Six semantic subject tokens (`subject-red`, `subject-gold`, `subject-blue`, `subject-green`, `subject-violet`, `subject-teal`). Never reuse subject colors for entry types or status badges.
   - **Shape = Type.** Entry kinds (`interview`, `video`, `record`, `book`, `article`, `image`, `document`, `audio`) and structural portals (child hubs, threads) are encoded by distinct shapes/icons.
   - Plain-language keys sit beside first-use symbols so first-time readers understand the visual grammar without a manual.
4. **Right of reply is guaranteed.** When any user publishes a Response anchored to a passage in an author's thread, the quoted author receives a notification and holds **one non-hideable "Author's reply" flag** rendered beside that response. No author "Misrepresenting" veto badge exists in v1 — disagreement is expressed through the guaranteed Reply Flag and linked counter-record.
5. **Honest history.** All entry content is stored in immutable `entry_version` rows. Editing an entry in a published thread **requires a non-empty `edit_note`**. Responses anchor to both `anchor_passage_id` and `anchor_version_id` plus `anchor_snapshot_text`, so later edits never silently rewrite what was responded to.
6. **Serious, but inviting.** Dark luminous graph surfaces for spatial exploration (Hub Graph, Line Graph); light typographic reading surfaces for deep reading (Reader, Sources, Compare), with full light/dark theme support.

---

## 2. Approved v1 Architectural Fixes

### Fix #1 — Child Hubs in Hub Graph
Child hubs (`hub.parent_hub_id IS NOT NULL`) render inside their parent's radial Hub Graph as distinct **double-ring portal nodes** orbiting the hub. Clicking a child hub portal drills directly into that child hub's graph and updates the breadcrumb trail (`Space / Parent Hub / Child Hub`). Nesting depth is unlimited; a database trigger (`check_hub_no_cycle`) prevents cycles.

### Fix #2 — Fair-Use Excerpting & Book Page Photo Capture
Every entry carries a `content_rights` classification:
- `owned` | `public_record` | `transcript` — full primary-source text is allowed.
- `third_party_excerpt` — copyrighted third-party articles and books store **only** a bounded quoted passage (max 1,500 chars) + optional bounded `context_before` / `context_after` (max 500 chars each) + canonical `source_url` (never a full pirated article or book body).
- Capture supports `POST /v1/capture/book-photo` (`media.kind = 'book_photo'`) with a `crop_box` (`{ x, y, width, height, page_number? }`) and guided prompt / OCR verification so physical books can be captured accurately under fair use.

### Fix #3 — Right-of-Reply Spam Protection
- Authors can link a single **reusable canonical Reply Flag** (`canonical_group_id`) across multiple responses that raise the same point, updating all linked flags cleanly without writing repetitive replies.
- Response lists sort **source-backed responses (`has_sources = true`) first**, followed by recency.
- Responses awaiting author review show a subtle `"Author notified on <date>"` indicator when `reply_flag.state = 'notified'`.

### Fix #4 — Thread Sections (Roadmaps & Event Groups)
Optional `thread_section` records (`kind: 'phase' | 'event_group'`) partition entries inside a thread:
- `phase`: ordered curriculum/narrative stages for **Expert Roadmaps** (e.g., Phase 1: Foundations, Phase 2: Empirical Evidence, Phase 3: Policy Tradeoffs).
- `event_group`: clusters multiple primary sources around a shared `event_date` on the Line Graph and Sources view (e.g., a single legislative hearing with video, roll-call record, and testimony PDF).

### Fix #5 — Unified Collapsible Studio Drawer
A single collapsible **Studio** drawer houses:
- **Ask Question Mode** (pointers only to matching entries/passages/notes — never invents facts; reserves a clean v2 extension slot for cited briefings).
- **Disagreement Markers** (highlights compare links and responses/reply flags within the current hub/thread).
- **Suggested Questions** (`hub.suggested_questions`).
- **Multi-Voice Audio Player** (plays cached or generated multi-voice briefings with synchronized chunk highlighting).

---

## 3. Resolved v1 Product Decisions

| Decision | v1 Resolution |
|---|---|
| Launch wedge | Public-figure & policy accountability / ongoing beats |
| Author dispute mechanism | Guaranteed Reply Flag only (no "Misrepresenting" veto badge) |
| Free plan audio | Unlimited listening to cached audio; daily cap (5/day) on **new** synthetic generation |
| Reader comments | Cut from v1 (`hub.comment_policy` defaults `'off'`). Responses + Passage Reactions handle discourse |
| Free plan quotas | 3 public hubs + 1 private/draft hub, up to 200 entries |
| Working name | Common Thread |

---

## 4. Data Model

All primary keys are **UUIDv7** (time-sortable, monotonically increasing). Core tables include `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`, and soft delete `deleted_at TIMESTAMPTZ NULL` (except immutable append-only tables `entry_version`, `audit_event`, `usage_event`).

### 4.1 Core Tables

| Table | Key Columns & Constraints |
|---|---|
| `users` | `id`, `email` (unique), `handle` (unique), `display_name`, `avatar_url`, `bio` |
| `spaces` | `id`, `owner_id -> users`, `handle` (unique), `name`, `kind` (`person \| org`), `plan` (`free \| pro \| team \| organization`) |
| `space_members` | `space_id -> spaces`, `user_id -> users`, `role` (`owner \| editor \| contributor`), PK `(space_id, user_id)` |
| `hubs` | `id`, `space_id -> spaces`, `parent_hub_id -> hubs NULL`, `title`, `summary`, `visibility` (`draft \| unlisted \| public`), `layout_default`, `position jsonb`, `comment_policy` (default `'off'`), `suggested_questions jsonb`. Cycle-prevention trigger on `parent_hub_id`. |
| `subjects` | `id`, `hub_id -> hubs`, `title`, `color_token` (`subject-red \| subject-gold \| subject-blue \| subject-green \| subject-violet \| subject-teal`), `sort_order` |
| `threads` | `id`, `hub_id -> hubs`, `title`, `summary`, `layout_default` (`line \| reader \| sources`), `entry_order` (`source_date \| event_date \| manual`), `visibility` (`draft \| unlisted \| public`), `status` (`draft \| published`) |
| `thread_subjects` | `thread_id -> threads`, `subject_id -> subjects`, `is_primary boolean`, PK `(thread_id, subject_id)` |
| `thread_sections` | `id`, `thread_id -> threads`, `title`, `kind` (`phase \| event_group`), `position int`, `event_date date NULL` |
| `entries` | `id`, `space_id -> spaces`, `thread_id -> threads NULL` (NULL = Inbox draft), `section_id -> thread_sections NULL`, `kind` (`interview \| video \| record \| book \| article \| image \| document \| audio`), `title`, `source_name`, `source_url`, `source_date`, `event_date`, `added_at`, `current_version_id -> entry_versions NULL`, `position_in_thread`, `is_key_moment boolean`, `content_rights` (`owned \| public_record \| transcript \| third_party_excerpt`), `withdrawn_at TIMESTAMPTZ NULL` |
| `entry_versions` | **Immutable.** `id`, `entry_id -> entries`, `version_no int`, `body text`, `context_before text NULL`, `context_after text NULL`, `transcript jsonb` (`[{start, end, speaker, text}]`), `quote_summary text NULL`, `edited_by -> users`, `edit_note text NULL`. Unique `(entry_id, version_no)`. DB trigger forbids UPDATE/DELETE. |
| `media` | `id`, `entry_id -> entries`, `kind` (`video \| audio \| pdf \| image \| book_photo`), `storage_key`, `duration_s`, `mime`, `checksum`, `crop_box jsonb NULL` |
| `passages` | `id`, `entry_version_id -> entry_versions`, `start_offset int`, `end_offset int`, `text text`, `speaker text NULL`, `timecode_start numeric NULL`, `timecode_end numeric NULL` |
| `notes` | `id`, `author_id -> users`, `target_type` (`thread \| entry \| passage`), `target_id uuid`, `body text`, `framing_tag text NULL`, `edit_history jsonb` |
| `links` | `id`, `from_ref_type` (`entry \| passage`), `from_ref_id uuid`, `to_ref_type` (`entry \| passage`), `to_ref_id uuid`, `label text`, `created_by -> users` |
| `responses` | `id`, `space_id -> spaces`, `thread_id -> threads`, `anchor_passage_id -> passages`, `anchor_version_id -> entry_versions`, `anchor_snapshot_text text`, `author_id -> users`, `has_sources boolean`, `state` (`draft \| published \| withdrawn`) |
| `reply_flags` | `id`, `response_id -> responses` (unique), `by_author_id -> users`, `body text NULL`, `reply_thread_id -> threads NULL`, `canonical_group_id uuid NULL`, `responder_reply_body text NULL`, `state` (`none \| notified \| answered`), `notified_at TIMESTAMPTZ NULL`, `answered_at TIMESTAMPTZ NULL`, `edit_history jsonb` |
| `reactions` | `id`, `user_id -> users`, `passage_id -> passages`, `kind` (`strongest_point \| needs_source \| useful`), unique `(user_id, passage_id, kind)` |
| `follows` | `user_id -> users`, `target_type` (`space \| hub \| thread`), `target_id uuid`, PK `(user_id, target_type, target_id)` |
| `notifications` | `id`, `user_id -> users`, `kind`, `payload jsonb`, `read_at TIMESTAMPTZ NULL` |
| `generated_audio` | `id`, `target_type`, `target_id`, `version_hash`, `voice_set`, `storage_key`, `duration_s`, `chunks jsonb` |
| `search_documents` | `id`, `ref_type`, `ref_id`, `space_id`, `hub_id`, `visibility`, `text`, `tsv tsvector`, `embedding vector(1536)` |
| `audit_events` | `id`, `actor_id`, `action`, `target_type`, `target_id`, `diff jsonb` |
| `usage_events` | `id`, `space_id`, `kind`, `amount` |
| `reports` | `id`, `reporter_id`, `target_type`, `target_id`, `reason` (`harassment \| misrepresentation \| spam \| illegal \| other`), `details`, `status` (`open \| reviewed \| resolved \| dismissed`) |
| `pronunciation_overrides` | `id`, `space_id`, `term`, `phonetic`, unique `(space_id, lower(term))` |

### 4.2 Row-Level Security (RLS) & Visibility Model
- **`public`**: readable by anonymous and authenticated users.
- **`unlisted`**: excluded from public search/hub listings for non-members, readable by direct ID/URL.
- **`draft`**: readable and searchable **only** by members of the owning `space` (`space_members` or `spaces.owner_id`).
- Postgres RLS policies read `current_setting('app.current_user_id', true)::uuid`. The embedded local repository in `@common-thread/schema` enforces the exact same visibility rules via `ActorContext`.

---

## 5. HTTP API Surface (`/v1`)

All endpoints live under `/v1`, validate inputs/outputs with Zod (`@common-thread/schema`), support `Idempotency-Key` headers on mutating requests, return cursor pagination (`{ items, next_cursor }`) for lists, and emit strong/weak `ETag` headers on public `GET` responses.

- **Auth**:
  - `POST /v1/auth/magic-link`
  - `POST /v1/auth/callback`
  - `POST /v1/auth/dev-login` *(local dev / E2E convenience, disabled when `NODE_ENV=production`)*
  - `POST /v1/auth/logout`
  - `GET /v1/me`
- **Spaces**:
  - `GET /v1/spaces/:handle`
  - `PATCH /v1/spaces/:id`
  - `GET /v1/spaces/:id/members`
  - `POST /v1/spaces/:id/members`
  - `DELETE /v1/spaces/:id/members/:userId`
- **Hubs**:
  - `GET /v1/hubs/:id`
  - `POST /v1/spaces/:id/hubs`
  - `PATCH /v1/hubs/:id`
  - `PUT /v1/hubs/:id/layout`
  - `GET /v1/hubs/:id/graph` *(returns subjects, threads with subject links, child hubs as portal nodes, cross-thread links, and summary counts)*
- **Subjects**:
  - `POST /v1/hubs/:id/subjects`
  - `PATCH /v1/subjects/:id`
- **Threads & Sections**:
  - `GET /v1/threads/:id`
  - `POST /v1/hubs/:id/threads`
  - `PATCH /v1/threads/:id`
  - `POST /v1/threads/:id/publish`
  - `POST /v1/threads/:id/unpublish`
  - `POST /v1/threads/:id/sections`
- **Entries & Versions**:
  - `GET /v1/entries/:id`
  - `GET /v1/entries/:id/versions`
  - `POST /v1/threads/:id/entries`
  - `PATCH /v1/entries/:id` *(creates new immutable `entry_version`; requires `edit_note` if thread is published)*
  - `POST /v1/entries/:id/withdraw`
- **Passages**:
  - `POST /v1/entries/:id/passages`
  - `GET /v1/passages/:id`
- **Notes**:
  - `POST /v1/notes`
  - `PATCH /v1/notes/:id`
  - `DELETE /v1/notes/:id`
- **Links**:
  - `POST /v1/links`
  - `DELETE /v1/links/:id`
  - `GET /v1/links/suggestions?thread=:id`
- **Compare**:
  - `GET /v1/compare?a=:ref&b=:ref` *(returns word-level LCS diff via `@common-thread/diff`, elapsed time span, and full provenance for both sides)*
- **Capture & Inbox**:
  - `POST /v1/capture/url`
  - `POST /v1/capture/upload`
  - `POST /v1/capture/book-photo`
  - `POST /v1/capture/text`
  - `GET /v1/inbox`
  - `POST /v1/inbox/:id/file`
- **Search & Studio**:
  - `GET /v1/search?q=&scope=&mode=auto`
  - `GET /v1/hubs/:id/suggested-questions`
- **Audio & Pronunciations**:
  - `POST /v1/audio`
  - `GET /v1/audio/:id`
  - `GET /v1/spaces/:id/pronunciations`
  - `PUT /v1/spaces/:id/pronunciations`
- **Responses & Reply Flags**:
  - `POST /v1/passages/:id/respond`
  - `GET /v1/passages/:id/responses`
  - `GET /v1/responses/:id`
  - `PUT /v1/responses/:id/reply-flag`
  - `GET /v1/responses/:id/reply-flag`
  - `POST /v1/responses/:id/reply-flag/reply`
- **Reactions, Follows, Notifications, Reports, Billing, Export**:
  - `PUT /v1/passages/:id/reactions/:kind`
  - `DELETE /v1/passages/:id/reactions/:kind`
  - `PUT /v1/follows`
  - `DELETE /v1/follows`
  - `GET /v1/notifications`
  - `POST /v1/notifications/read`
  - `POST /v1/reports`
  - `POST /v1/billing/checkout`
  - `POST /v1/billing/portal`
  - `POST /v1/billing/webhooks/stripe`
  - `POST /v1/export`
  - `GET /v1/export/:id`

---

## 6. View & UX Contracts

- **Hub Graph (`/spaces/:handle/hubs/:hubId`)**: Dark luminous radial canvas. Subjects arrange radially with their semantic color tokens. Multi-subject threads (e.g., `Rent-pricing software` in `Sen. Calloway` + `Rent control`) render with split/ring color indicators positioned between their subjects. Child hubs render as double-ring portal nodes; clicking navigates into the child hub and updates breadcrumbs.
- **Thread Views (`/threads/:threadId`)**: Three switchable views — **Line** (chronological timeline with optional `event_group` clusters and key-moment markers), **Reader** (typographic Gelasio source / Fira Sans author layout with optional `phase` roadmap headers), and **Sources** (structured primary-source table/cards with rights & version metadata).
- **Compare View (`/compare?a=...&b=...`)**: Side-by-side chronological diff powered by `@common-thread/diff` (`diffWords`, `formatElapsedTime`), displaying red strikethrough on older text, green highlights on newer text, elapsed mini-line (e.g., `3 yrs, 7 mos`), and immutable source links on both sides.
- **Studio Drawer**: Collapsible right-hand drawer housing Ask Question Mode (strictly pointers to entries/passages/notes), Disagreement markers, Suggested Questions, and the Multi-voice Audio Player.

---

## 7. Key Acceptance Tests

| ID | Verification |
|---|---|
| **A1–A3** | Hub Graph renders subjects, multi-subject thread positioning, double-ring child hub portal navigation, and plain-language color/shape keys. |
| **A4** | 300-node stress hub (`generateStressHub(300)`) renders and pans/zooms smoothly at interactive frame rates. |
| **B1–B2** | Line / Reader / Sources views render all 8 entry kinds, `phase` roadmaps, `event_group` clusters, and distinct Three Voices typography. |
| **C1–C2** | Compare view shows word-level LCS diff + `"3 yrs, 7 mos"` elapsed span between Sen. Calloway's 2021 and 2024 statements; `@common-thread/diff` passes 20+ reference fixtures with exact text reconstruction. |
| **D1–D2** | Honest history: published entry edits create a new immutable `entry_version` and reject missing `edit_note`; version history shows v1 and v2 with edit notes. |
| **E1–E3** | Right of Reply: responses anchor to `entry_version_id` + `anchor_snapshot_text`; source-backed responses sort first; Author's Reply Flag is non-hideable and supports reusable `canonical_group_id`; unflagged responses show `"Author notified on <date>"`. |
| **F1–F2** | Fair use & Capture: `third_party_excerpt` rejects overly long bodies or missing `source_url`; `book-photo` capture stores `crop_box`; Inbox filing assigns entries to threads. |
| **G1–G2** | Studio drawer: Ask Question returns strictly grounded pointers; Multi-voice Audio plays cached audio with synchronized chunks and enforces Free plan new-generation cap. |
| **L1** | Permissions & RLS: draft threads (e.g. `Internal FOIA Follow-up (Draft)`) are visible to `civic-record` members and completely hidden (404 / omitted from search & graph) for non-members and anonymous users. |
