# PEAKOK Database Architecture — Supabase PostgreSQL + Drizzle ORM

- **Purpose:** Proposed Postgres schema, Drizzle ORM/Kit setup, connection strategy, migrations, and RLS for game history + progress sync.
- **Status:** APPROVED FOR IMPLEMENTATION — Decisions E/F applied 2026-12-14 (see `IMPLEMENTATION_READINESS_REVIEW.md`). Migrations generated but NOT applied to production pending explicit approval.
- **Research checked:** 2026-12-14. Sources: Supabase Drizzle guide, Supabase connection-pooling guide, Drizzle Kit docs, `npm view` (drizzle-orm 0.45.4, drizzle-kit 0.31.11, postgres 4.3.0 latest stable).
- **Related:** `PEAKOK_GAME_HISTORY_SPECIFICATION.md`, `PEAKOK_AUTH_AND_SYNC_ARCHITECTURE.md`, `PEAKOK_IMPLEMENTATION_ROADMAP.md`

---

## 1. Architectural boundaries (non-negotiable)

PEAKOK is `output: "export"` — a fully static site. Therefore:

| Layer | Technology | Where it runs |
|---|---|---|
| Browser app | Supabase JS (`@supabase/ssr` browser client, already installed) → PostgREST/Data API under RLS | Client only |
| Schema definition + migrations | Drizzle ORM schema (`drizzle/schema.ts`) + Drizzle Kit | **Node tooling only** — CLI, scripts, CI |
| Direct Postgres | `postgres` (Postgres.js) driver via `drizzle-orm/postgres-js` | **Never in `app/`, `src/components/`, or any client bundle** |

- `DATABASE_URL` / `MIGRATION_DATABASE_URL` must **never** carry a `NEXT_PUBLIC_` prefix and must never be imported by client code. `.env*` is already gitignored (`.env.example` excepted).
- Do NOT add `drizzle-orm`/`postgres` imports under `app/` or `src/components/`. Enforce with a lint rule or code review checklist (ESLint `no-restricted-imports` for client dirs — proposed, cheap).
- Supabase Data API stays enabled — auth + all user data reads/writes go through `supabase.from(...)` with the user's JWT so RLS applies.

## 2. Verified project state

- Supabase project `wreywwcwmdqnyisnqnos`, region `ap-southeast-1`, Postgres **17.12**, status `ACTIVE_HEALTHY` (verified via MCP 2026-12-14; previously auto-paused on free tier).
- Existing schema: only `public.todos` (public-read demo table, intentional). **No `supabase/migrations/` directory exists** — the `todos` table was created out-of-band.
- `supabase/config.toml` exists for Supabase CLI local dev but is not wired to a migration history.
- **Migration authority decision (recommended):** adopt **Drizzle migrations as the single canonical migration history** for all *new* tables (`game_sessions`, `session_item_feedback`, `user_progress`). Rationale: the prompt requires Drizzle; there is no existing SQL migration history to conflict with; `drizzle-kit generate/migrate` produces reviewable versioned SQL. The legacy `todos` table stays unmanaged by Drizzle (mark it out-of-scope; do not import it into the Drizzle schema — or introspect it read-only if desired, but simplest is to leave it alone). Document this decision in the decision log; do not create a parallel `supabase/migrations/` history.

## 3. Connection strategy

From Supabase's connection docs (checked 2026-12-14):

| Use | Mode | Why |
|---|---|---|
| `drizzle-kit generate` | none (offline) | generates SQL from schema diff — no DB needed |
| `drizzle-kit migrate` / ad-hoc Node scripts | **Session pooler, port 5432** (`MIGRATION_DATABASE_URL`) | Supabase recommends direct connections for migrations; on IPv4-only Windows networks the shared **session-mode** pooler is the documented IPv4 alternative and supports prepared statements/session state |
| Transaction pooler 6543 (`DATABASE_URL`) | avoid for migrations | transaction mode lacks prepared statements (`prepare:false` required) and session state; fine only for serverless request handlers — which PEAKOK doesn't have |
| Browser app | Data API only | no Postgres connection from the client, ever |

Env layout (`.env.local`, gitignored; `.env.example` gets placeholders only):

```env
# Session pooler (port 5432) or direct connection — used by drizzle-kit
# migrate and Node scripts. The ONLY database credential this project needs:
# the static app never opens a Postgres connection (Data API only).
MIGRATION_DATABASE_URL="postgresql://postgres.wreywwcwmdqnyisnqnos:[YOUR-PASSWORD]@[POOLER-HOST]:5432/postgres"
```

- **No `DATABASE_URL` is configured.** The transaction-mode pooler (6543) exists for serverless request handlers, which PEAKOK does not have. Do not add it "for completeness"; if a future script genuinely needs it, configure it separately with `prepare: false`.
- Copy the connection string verbatim from Dashboard → Connect; do not hand-construct pooler hostnames (they encode project ref + region and are not guessable). Do not assume the previous region/password still applies.
- Migration scripts must fail clearly when `MIGRATION_DATABASE_URL` is missing — never fall back to `DATABASE_URL` (Decision F/master prompt §9.F).
- `drizzle-kit` reads env via `dotenv`/its own `.env` loading — verify against the installed version at implementation.

## 4. Proposed schema

Three tables. `auth.users` is owned by Supabase Auth — **no app-level users table**; ownership is `user_id uuid references auth.users(id) on delete cascade`.

### 4.1 `game_sessions`

One row per recorded session (round completion, survival end, typer attempt; abandoned optional per history spec §6).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `uuid` | PK, `default gen_random_uuid()` | server id; client also supplies `client_session_id` for idempotent sync |
| `client_session_id` | `uuid` | NOT NULL | generated on device at session start — idempotency key |
| `user_id` | `uuid` | NOT NULL → `auth.users(id)` ON DELETE CASCADE | owner |
| `game_mode` | `text` | NOT NULL, CHECK in (`speedrun`,`survival`,`flashcards`,`typeRomaji`,`learn`) | |
| `deck_id` | `text` | NULL | `hiragana`,`katakana`,`kanji-n5`,`vocab-opposites`,`mixed` |
| `variant` | `text` | NOT NULL DEFAULT `'deck'` | `deck`,`pack`,`customSet`,`weak`,`survival-pool:*`,`lobby-flashcards`,`deck-flashcards` |
| `status` | `text` | NOT NULL, CHECK in (`completed`,`abandoned`) | gameplay outcome lives in `result.endReason`, not here (Decision C) |
| `config` | `jsonb` | NOT NULL DEFAULT `'{}'` | RoundConfig + mode extras snapshot (pool descriptor, questionKind, choiceCount, survivalPrefs, flashcardConfig, includeDakuten, challenge, listenKind, selectedPack) |
| `result` | `jsonb` | NOT NULL DEFAULT `'{}'` | mode-specific payload (endReason, unansweredIds, pool stats…) |
| `score` | `integer` | NULL | NULL for modes without scoring |
| `answered_count` | `integer` | NOT NULL DEFAULT 0 | |
| `correct_count` | `integer` | NOT NULL DEFAULT 0 | |
| `best_combo` | `integer` | NULL | |
| `questions_total` | `integer` | NULL | |
| `lives_remaining` | `integer` | NULL | survival only |
| `duration_ms` | `integer` | NULL | |
| `started_at` | `timestamptz` | NOT NULL | |
| `ended_at` | `timestamptz` | NULL | null while in progress (v1 records only finished sessions) |
| `app_version` | `text` | NULL | dataset/schema skew marker |
| `created_at` | `timestamptz` | NOT NULL DEFAULT `now()` | |

Indexes/constraints:

- `UNIQUE (user_id, client_session_id)` — idempotent upsert key.
- `UNIQUE (id, user_id)` — **required target for the composite FK from `session_item_feedback`** (Decision E). Guarantees a feedback row can only attach to a session owned by the same user.
- `(user_id, started_at DESC)` — history list.
- `(user_id, game_mode, started_at DESC)` — filtered history.
- `(user_id, deck_id, started_at DESC)` — per-deck views.

### 4.2 `session_item_feedback`

One row per negative learning event — NOT all are objectively wrong answers (Decision A):

| `feedback_kind` | Meaning | `chosen` | `correct_answer` |
|---|---|---|---|
| `incorrect_answer` | wrong submitted answer (MC pick / failed type check) | submitted text | expected answer |
| `timeout` | per-question timer expired | NULL | expected answer |
| `self_grade_again` | flashcard flip-mode "Again" self-assessment | NULL — never fabricate a submission | expected answer |

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `uuid` | PK default `gen_random_uuid()` | |
| `session_id` | `uuid` | NOT NULL | part of composite FK |
| `user_id` | `uuid` | NOT NULL → `auth.users(id)` ON DELETE CASCADE | denormalized for RLS + composite FK |
| `client_feedback_id` | `uuid` | NOT NULL | idempotency within session uploads |
| `feedback_kind` | `text` | NOT NULL, CHECK in (`incorrect_answer`,`timeout`,`self_grade_again`) | |
| `item_id` | `text` | NOT NULL | kana id / kanji char / vocab id |
| `item_label` | `text` | NOT NULL | display glyph/word |
| `origin_deck_id` | `text` | NULL | for mixed sessions |
| `question_kind` | `text` | NULL, CHECK in (`meaning`,`reading`) | |
| `question_index` | `integer` | NOT NULL | 0-based position in round |
| `chosen` | `text` | **NULL** | NULL for timeout/self-grade (Decision A) |
| `correct_answer` | `text` | **NULL** | expected `answerLabel`; NULL only if source lacked it |
| `response_ms` | `integer` | NULL | |
| `occurred_at` | `timestamptz` | NOT NULL | |
| `snapshot` | `jsonb` | NOT NULL DEFAULT `'{}'` | question prompt/options/reveal/card data |

**Composite ownership FK (Decision E — relational integrity, not just RLS):**

```sql
alter table public.session_item_feedback
  add constraint session_item_feedback_session_owner_fk
  foreign key (session_id, user_id)
  references public.game_sessions (id, user_id)
  on delete cascade;
```

This makes it impossible at the database level to attach feedback to another user's session, even if RLS were misconfigured. `user_id` is also independently FK'd to `auth.users` for cascade-on-account-delete.

Indexes:

- `UNIQUE (session_id, client_feedback_id)` — idempotent upload.
- `(user_id, item_id)` — per-item feedback aggregation.
- `(user_id, occurred_at DESC)` — recent-feedback view.
- `(session_id)` explicit index for cascade deletes.

### 4.3 `user_progress`

One row per user — the cloud mirror of the account-scoped `SaveData` blob.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `user_id` | `uuid` | PK → `auth.users(id)` ON DELETE CASCADE | one row per user |
| `data` | `jsonb` | NOT NULL | serialized `SaveData` (versioned by `data_version`) |
| `data_version` | `integer` | NOT NULL DEFAULT 1 | bump when SaveData shape changes; client `mergeSave` already sanitizes |
| `revision` | `integer` | NOT NULL DEFAULT 1 | **server-managed optimistic-concurrency counter (Decision F)** — incremented on every accepted write; clients must present the revision they based their write on |
| `updated_at` | `timestamptz` | NOT NULL DEFAULT `now()` | last cloud write (server clock — trustworthy) |
| `client_updated_at` | `timestamptz` | NULL | diagnostic only — client clocks are unreliable and MUST NOT decide conflicts (Decision F) |

Rationale for jsonb blob vs normalized mastery tables: the save is already a sanitized, versioned blob; normalizing mastery into rows adds sync complexity (partial merges, per-item conflicts) for zero current query need. Dashboard stats come from `game_sessions`/`session_item_feedback`, not from mastery rows. **If** per-item cloud queries become necessary later, add `item_mastery` table then — do not pre-build it.

Optional v1.1: `sync_queue` is NOT a table — retry state lives client-side (see AUTH doc).

### 4.4 ERD

```mermaid
erDiagram
    auth_users ||--o{ game_sessions : owns
    auth_users ||--o{ session_item_feedback : owns
    auth_users ||--|| user_progress : has
    game_sessions ||--o{ session_item_feedback : contains

    game_sessions {
        uuid id PK
        uuid client_session_id "idempotency"
        uuid user_id FK
        text game_mode
        text deck_id
        text variant
        text status
        jsonb config
        jsonb result
        integer score
        integer answered_count
        integer correct_count
        integer best_combo
        integer questions_total
        integer lives_remaining
        integer duration_ms
        timestamptz started_at
        timestamptz ended_at
        timestamptz created_at
    }
    session_item_feedback {
        uuid id PK
        uuid session_id FK "composite with user_id"
        uuid user_id FK
        uuid client_feedback_id "idempotency"
        text feedback_kind "incorrect_answer|timeout|self_grade_again"
        text item_id
        text item_label
        text origin_deck_id
        text question_kind
        integer question_index
        text chosen "NULL for timeout/self-grade"
        text correct_answer "NULL allowed"
        integer response_ms
        timestamptz occurred_at
        jsonb snapshot
    }
    user_progress {
        uuid user_id PK_FK
        jsonb data
        integer data_version
        integer revision "server-managed"
        timestamptz updated_at
        timestamptz client_updated_at "diagnostic only"
    }
```

## 5. RLS policies (draft — review before apply)

Enable RLS on all three tables. All access is owner-scoped; no public access.

```sql
alter table public.game_sessions enable row level security;
alter table public.session_item_feedback enable row level security;
alter table public.user_progress enable row level security;

-- game_sessions: owner full access
create policy "sessions_owner_select" on public.game_sessions
  for select to authenticated using (auth.uid() = user_id);
create policy "sessions_owner_insert" on public.game_sessions
  for insert to authenticated with check (auth.uid() = user_id);
create policy "sessions_owner_update" on public.game_sessions
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "sessions_owner_delete" on public.game_sessions
  for delete to authenticated using (auth.uid() = user_id);

-- session_item_feedback: same owner pattern (insert typically arrives with its session)
create policy "feedback_owner_all" on public.session_item_feedback
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- user_progress: owner full access, single row
create policy "progress_owner_all" on public.user_progress
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

Notes:
- `anon` role gets **nothing** — guests never touch these tables (guest data is localStorage-only until sign-in).
- No UPDATE policy needed on `session_item_feedback` for v1 (feedback is immutable once written) — keep SELECT/INSERT/DELETE only if desired; `for all` is simpler, tighten on review.
- Cross-user feedback attachment is blocked twice: RLS `with check (auth.uid() = user_id)` AND the composite FK `(session_id, user_id) → game_sessions(id, user_id)` — the FK is the relational guarantee, RLS is the second layer (Decision E).
- `user_id` is always set server-side-trusted? **No** — the client sends `user_id`; RLS `with check (auth.uid() = user_id)` is what makes spoofing impossible. The client must set `user_id = session.user.id` explicitly on every insert (PostgREST does not auto-fill).
- Optional hardening: a `before insert` trigger forcing `user_id = auth.uid()` — defense in depth; decide at implementation.

## 6. Drizzle schema (canonical — implemented in `drizzle/schema.ts`)

Drizzle expresses tables/columns/indexes; the composite FK, `auth.users` FKs, CHECK constraints, and RLS live in hand-written custom migrations (`drizzle-kit generate --custom`) since they reference Supabase's `auth` schema and policies the generator doesn't model.

`drizzle/schema.ts` (target shape):

```ts
import {
  pgTable, uuid, text, timestamp, integer, jsonb, index, uniqueIndex,
} from "drizzle-orm/pg-core";

export const gameSessions = pgTable(
  "game_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientSessionId: uuid("client_session_id").notNull(),
    userId: uuid("user_id").notNull(),
    gameMode: text("game_mode").notNull(),
    deckId: text("deck_id"),
    variant: text("variant").notNull().default("deck"),
    status: text("status").notNull(),
    config: jsonb("config").notNull().default({}),
    result: jsonb("result").notNull().default({}),
    score: integer("score"),
    answeredCount: integer("answered_count").notNull().default(0),
    correctCount: integer("correct_count").notNull().default(0),
    incorrectCount: integer("incorrect_count").notNull().default(0),
    accuracy: integer("accuracy"), // basis points 0–10000, or store real? — decide at impl; jsonb result may suffice
    bestCombo: integer("best_combo"),
    questionsTotal: integer("questions_total"),
    livesRemaining: integer("lives_remaining"),
    durationMs: integer("duration_ms"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    appVersion: text("app_version"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("game_sessions_user_client_uq").on(t.userId, t.clientSessionId),
    uniqueIndex("game_sessions_id_user_uq").on(t.id, t.userId), // composite-FK target (Decision E)
    index("game_sessions_user_started_idx").on(t.userId, t.startedAt),
    index("game_sessions_user_mode_idx").on(t.userId, t.gameMode, t.startedAt),
    index("game_sessions_user_deck_idx").on(t.userId, t.deckId, t.startedAt),
  ],
);

export const sessionItemFeedback = pgTable(
  "session_item_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id").notNull(),
    userId: uuid("user_id").notNull(),
    clientFeedbackId: uuid("client_feedback_id").notNull(),
    feedbackKind: text("feedback_kind").notNull(),
    itemId: text("item_id").notNull(),
    itemLabel: text("item_label").notNull(),
    originDeckId: text("origin_deck_id"),
    questionKind: text("question_kind"),
    questionIndex: integer("question_index").notNull(),
    chosen: text("chosen"), // NULL for timeout/self_grade_again
    correctAnswer: text("correct_answer"), // NULL allowed
    responseMs: integer("response_ms"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    snapshot: jsonb("snapshot").notNull().default({}),
  },
  (t) => [
    uniqueIndex("session_item_feedback_session_client_uq").on(t.sessionId, t.clientFeedbackId),
    index("session_item_feedback_user_item_idx").on(t.userId, t.itemId),
    index("session_item_feedback_user_occurred_idx").on(t.userId, t.occurredAt),
    index("session_item_feedback_session_idx").on(t.sessionId),
  ],
);

export const userProgress = pgTable("user_progress", {
  userId: uuid("user_id").primaryKey(),
  data: jsonb("data").notNull(),
  dataVersion: integer("data_version").notNull().default(1),
  revision: integer("revision").notNull().default(1), // server-managed (Decision F)
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  clientUpdatedAt: timestamp("client_updated_at", { withTimezone: true }),
});
```

FKs to `auth.users`: **RESOLVED (Decision E / Open Q21)** — add in a custom SQL migration: `user_id uuid not null references auth.users(id) on delete cascade` on all three tables, plus the composite `(session_id, user_id) → game_sessions(id, user_id)` FK on feedback. Drizzle columns stay unreferenced to avoid coupling to Supabase's managed `auth` schema; the SQL migration owns referential integrity. Do NOT let a later `drizzle-kit generate` diff drop these — keep the auth-schema objects out of `drizzle/schema.ts` and verify generated diffs before applying.

CHECK constraints (`game_mode`, `status`, `feedback_kind`, `question_kind`) and RLS policies: hand-written custom migration, verified against drizzle-kit output so they aren't accidentally dropped on regeneration.

## 7. Drizzle Kit configuration

`drizzle.config.ts` (PROPOSED; verify option names against installed `drizzle-kit@0.31.x` — v1.0 RC exists but stable is recommended):

```ts
import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./drizzle/schema.ts",
  out: "./drizzle/migrations",
  dbCredentials: {
    url: process.env.MIGRATION_DATABASE_URL!,
  },
});
```

`scripts/db/client.ts` (Node-only; used by future sync-verification/backfill scripts — NOT imported by app code):

```ts
import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error("MIGRATION_DATABASE_URL is required for db scripts");
// NEVER fall back to DATABASE_URL — transaction-pooler URLs are unsuitable
// for migration tooling and are not configured for this project.

const client = postgres(url, { prepare: false });
export const db = drizzle(client);
```

`package.json` additions (future phase, not now):

```json
"dependencies": { "drizzle-orm": "^0.45.4", "postgres": "^4.3.0" },
"devDependencies": { "drizzle-kit": "^0.31.11", "dotenv": "^17.x" }
```

Note: `dotenv` may already be a transitive dep — check before adding; drizzle-kit loads `.env` itself in recent versions.

Commands (documented for implementation phase):

```bash
npm install drizzle-orm postgres
npm install -D drizzle-kit
npx drizzle-kit generate          # schema → SQL in drizzle/migrations
npx drizzle-kit migrate           # apply via MIGRATION_DATABASE_URL
npx drizzle-kit check             # collision check before committing migrations
npx drizzle-kit studio            # optional local DB browser
```

## 8. Migration workflow (canonical)

1. Edit `drizzle/schema.ts` (+ hand-written custom migration for FKs/RLS/policies the generator can't express — drizzle-kit supports `drizzle-kit generate --custom`).
2. `npx drizzle-kit generate` → review generated SQL for destructive ops.
3. `npx drizzle-kit check` for collisions.
4. Apply to dev/staging first; for this project the Supabase project IS production — apply via `migrate` only after explicit approval, or via Supabase MCP `apply_migration` with the reviewed SQL (keeps a record in Supabase dashboard too — pick ONE recording path; recommend drizzle-kit migrate as canonical, dashboard SQL editor only for emergencies).
5. RLS policies are applied as part of migrations (custom SQL migration files).
6. Never `drizzle-kit push` against the hosted project — push is for disposable/local DBs only.
7. Keep `drizzle/migrations/` journal (`meta/_journal.json`) committed.

## 9. Data retention & lifecycle

- Sessions/mistakes grow unboundedly per user. v1 caps: client keeps last ~200 sessions; cloud keeps all (cheap at this scale) — add a retention policy (e.g., rollup sessions older than 12 months into monthly aggregates) only if size becomes an issue. Free-tier DB is 500 MB — at ~2 KB/session this is ~250k sessions before pressure; fine.
- Account deletion: `auth.users` cascade deletes all three tables' rows automatically **if** FKs are added (see §6 decision). Document in account UI copy (v1.1).
- Guest data loss on cache clear is expected — the account screen should say so plainly.

## 10. Open decisions for this doc — RESOLVED 2026-12-14

- FK to `auth.users`: **raw-SQL custom migration** (`references auth.users(id) on delete cascade`) with Drizzle columns unreferenced — keeps Supabase's managed schema out of Drizzle's ownership.
- Composite feedback→session ownership FK: **required** (Decision E) — `(session_id, user_id) → game_sessions(id, user_id)` + `UNIQUE(id, user_id)` on sessions.
- CHECK constraints: **custom migration** (verified not dropped by later generates).
- Whether `drizzle-kit pull` introspection should adopt `todos` — **NO** (leave unmanaged).
- drizzle-orm stable 0.45.x vs v1.0 RC — **stable** (Decision: pin latest stable ≥7 days old at install time).
- `entities.roles.provider: "supabase"` — evaluate at implementation; not required for v1.
- `accuracy` column on `game_sessions`: store as `real` 0–1 or omit (derivable from counts + mode semantics per Decision J — self-grades excluded). Final call at implementation; counts are authoritative.
