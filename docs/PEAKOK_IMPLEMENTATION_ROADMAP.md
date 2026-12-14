# PEAKOK Implementation Roadmap — Game History, Learning Dashboard & Optional Google Auth

- **Purpose:** Master implementation plan. Each phase is executable by a fresh session without this conversation's context.
- **Status:** READY FOR IMPLEMENTATION (Phases D0–D2 = discovery, COMPLETE via the docs set; implementation starts at Phase 1)
- **Last reviewed:** 2026-12-14
- **Related docs:** `PEAKOK_GAME_MODE_INVENTORY.md` · `PEAKOK_GAME_HISTORY_SPECIFICATION.md` · `PEAKOK_LEARNING_DASHBOARD_UX_SPEC.md` · `PEAKOK_DATABASE_AND_DRIZZLE_SCHEMA.md` · `PEAKOK_AUTH_AND_SYNC_ARCHITECTURE.md` · `PEAKOK_QA_AND_ACCEPTANCE_PLAN.md` · `PEAKOK_OPEN_QUESTIONS_AND_DECISIONS.md`

---

## Document map & status legend

| Doc | Status |
|---|---|
| GAME_MODE_INVENTORY | VERIFIED |
| GAME_HISTORY_SPECIFICATION | APPROVED (Decisions A–J applied) |
| LEARNING_DASHBOARD_UX_SPEC | APPROVED |
| DATABASE_AND_DRIZZLE_SCHEMA | APPROVED (Decision E/F applied) |
| AUTH_AND_SYNC_ARCHITECTURE | APPROVED (Decision F/G/H applied) |
| QA_AND_ACCEPTANCE_PLAN | APPROVED |
| OPEN_QUESTIONS_AND_DECISIONS | Product decisions RESOLVED; external items pending (see §B) |
| IMPLEMENTATION_READINESS_REVIEW | COMPLETE — Phase 0 gate passed 2026-12-14 |
| This roadmap | IN PROGRESS |

Statuses: DISCOVERED · VERIFIED · PROPOSED · NOT STARTED · READY FOR IMPLEMENTATION · BLOCKED · APPROVAL REQUIRED · COMPLETED

---

## Phase 0 — Baseline audit (COMPLETE)

Verified 2026-12-14:

- Branch `main`; uncommitted working-tree changes exist (ecosystem setup: tests, CI, MCP configs, skills, docs) — **do not discard**; new work should be committed on top or in a feature branch per user preference.
- Stack: Next.js 16.4.6 static export, React 19.3, TS strict, Tailwind v4, Base UI, `@supabase/ssr` + `supabase-js`, Vitest 5, Playwright (5 projects vs `out/`).
- App shape: single-route reducer SPA; 4 decks; modes speedrun/survival/typeRomaji/flashcards + study/learn/packs/customSet containers.
- Persistence: `pekok-save-v1` localStorage blob only. No sessions, no auth, no cloud game data.
- Supabase project `wreywwcwmdqnyisnqnos` ACTIVE_HEALTHY, Postgres 17.12, ap-southeast-1; only `todos` table; no migration history.
- Env: `.env.local` has `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (public keys, fine). `.env*` gitignored; `.env.example` has placeholders.
- Tests: 117 Vitest unit tests reported; Playwright specs currently `flashcards.spec.ts` + `vocab-opposites.spec.ts` only — **re-verify counts before planning test deltas**.
- `nodemailer` in dependencies with no found imports — flag, don't remove without asking.

**Exit criteria:** met.

## Phase 1 — Game discovery (COMPLETE)

`PEAKOK_GAME_MODE_INVENTORY.md` — all playable modes verified from source. No assumed games.

**Exit criteria:** met.

## Phase 2 — Product/UX/data specs (COMPLETE, pending approval)

History spec, UX spec, DB schema, auth architecture written. Approval needed on the four PROPOSED docs before implementation phases that depend on them.

---

## Implementation phases

### Phase 1 — Local session & mistake recording (Guest Mode foundation)

| | |
|---|---|
| **Objective** | Every round-mode session and typer attempt produces a `SessionRecord` (+ embedded mistakes) in a new local history store. Zero UI changes required beyond nothing — purely instrumentation + storage. |
| **Prerequisites** | Phase 2 docs approved (esp. history spec). |
| **Scope** | `src/game/history.ts` (types + store, `pekok-history-v1`), `src/game/historyRecord.ts` (pure builder: AppState/round snapshot → SessionRecord), wire into `GameApp` round-results effect (alongside existing bests/stats write, keyed by `roundId`), typer instrumentation in `TypeRomajiScreen`/`typerReducer` (emit session on end), optional abandoned-session capture via `exitToLobby`/`pagehide` hook. Extend `SaveData`? **No** — history is a separate key. |
| **Out of scope** | Dashboard UI, sync, auth, cloud. No changes to scoring/mastery. |
| **Relevant files** | `src/game/history.ts` (new), `src/game/history.test.ts` (new), `app/components/GameApp.tsx`, `src/components/TypeRomajiScreen.tsx`, possibly `src/types.ts` (record types), `src/game/reducer.ts` (only if abandoned-capture needs an action — prefer intercepting in GameApp) |
| **Database impact** | none |
| **Dependencies** | none new |
| **Deliverables** | Local history store; every completed speedrun/survival/flashcards/typer session persisted with mistakes; unit tests for record building + store merge/sanitize/trim |
| **Tests** | Vitest: record builder per mode, store load/save sanitize, cap/trim, idempotent roundId handling. E2E: play a round → reload → history key populated (can assert localStorage). |
| **Acceptance criteria** | `npm run verify` green; manual: finish a survival round, reload, `pekok-history-v1` contains session + mistakes; typer attempt recorded with endReason. |
| **Risks** | Recording bugs corrupting gameplay — mitigate: recorder is side-effect-only, wrapped best-effort; reducer untouched or minimally touched. Typer local state → need a completion callback (refactor typerReducer host slightly). |
| **Rollback** | Feature-flag the recorder (`pekok-history-v1` simply stops being written); git revert. |
| **Manual actions** | none |
| **Handoff** | Phase 4 needs stable `SessionRecord`/`MistakeRecord` types — freeze them here. |

### Phase 2 — Drizzle ORM + schema foundation (no production apply)

| | |
|---|---|
| **Objective** | Drizzle schema, kit config, Node db client, and generated migrations exist and are reviewed — database unchanged. |
| **Prerequisites** | DB doc approved; Supabase project active (verified). |
| **Scope** | `npm i drizzle-orm postgres` + `npm i -D drizzle-kit` (+ `dotenv` if needed); `drizzle/schema.ts`; `drizzle.config.ts`; `scripts/db/client.ts`; `.env` + `.env.example` placeholders for `DATABASE_URL`/`MIGRATION_DATABASE_URL`; `npx drizzle-kit generate` → review SQL; custom migration for FKs to `auth.users`, CHECK constraints, RLS policies, indexes. Optionally `npx skills add supabase/agent-skills` if missing (skills already present — skip). |
| **Out of scope** | Applying migrations to the hosted DB; any RLS change on `todos`; drizzle imports in client code. |
| **Relevant files** | `drizzle/**`, `drizzle.config.ts`, `scripts/db/**`, `.env.example`, `package.json`, maybe `eslint.config.mjs` (no-restricted-imports) |
| **Database impact** | Generated SQL reviewed only |
| **Dependencies** | drizzle-orm ~0.45.x, drizzle-kit ~0.31.x, postgres ~4.x — pin versions ≥7 days old |
| **Deliverables** | Schema + migrations folder + docs updated; `drizzle-kit check` clean |
| **Tests** | `drizzle-kit generate` reproducible; typecheck passes; lint passes; verify no client imports of drizzle/postgres |
| **Acceptance criteria** | Reviewed migration SQL matches DB doc; `npm run verify` green; user approves SQL before any `migrate` |
| **Risks** | drizzle-kit version drift (v1 RC exists — use stable); pooler mode wrong for migrate (use session pooler 5432); secrets in `.env` committed accidentally (gitignored — verify `git check-ignore .env`) |
| **Rollback** | Delete drizzle dirs/config; `npm uninstall` |
| **Manual actions** | User supplies DB password → `.env` (never committed); optionally restore-free-tier already done |
| **Handoff** | Phase 3 applies the reviewed migration. |

### Phase 3 — Apply schema + RLS (gated)

| | |
|---|---|
| **Objective** | Tables + RLS live on `wreywwcwmdqnyisnqnos`. |
| **Prerequisites** | Phase 2 approved SQL; explicit user authorization to modify the database. |
| **Scope** | `npx drizzle-kit migrate` (session pooler) OR Supabase MCP `apply_migration` with same SQL — pick one canonical path (recommend drizzle-kit); verify tables, constraints, indexes, policies via `list_tables`/SQL; test RLS isolation manually (two test users or anon vs authenticated). |
| **Out of scope** | Data writes; `todos` changes; auth provider config. |
| **Acceptance criteria** | Tables exist; `anon` select denied; authenticated owner CRUD works; cross-user denied. |
| **Risks** | Applying to wrong project — triple-check project ref; free-tier pause mid-work. |
| **Rollback** | `drop table` migration (destructive — needs same authorization level). |
| **Manual actions** | Authorization; DB password in env. |
| **Handoff** | Phase 5/6 can write real rows. |

### Phase 4 — Guest history UI (dashboard read path, local only)

| | |
|---|---|
| **Objective** | Progress hub + history + session detail + mistakes screens reading local history — fully working for guests, no auth dependency. |
| **Prerequisites** | Phase 1 records stable; UX spec approved. |
| **Scope** | New `Screen` values + screens (`ProgressScreen`, `HistoryScreen`, `SessionDetailScreen`, `MistakesScreen`) + `useLearningHistory` hook + TopBar menu entry + lobby link; `backAction` cases; shared `SessionCard`/`StatBlock`/`MistakeRow`; "Practice missed" wiring to real existing flows (startWeakRound/custom learn/flashcard weak pool — only where a real path exists). |
| **Out of scope** | Account screen auth actions (shell only), cloud reads, sync. |
| **Relevant files** | `src/components/*Screen.tsx` (new), `src/game/reducer.ts` (Screen union usage — actually Screen type in types.ts), `src/types.ts`, `TopBar.tsx`, `LobbyScreen.tsx`, `app/components/GameApp.tsx`, `app/globals.css` |
| **Database impact** | none |
| **Dependencies** | none |
| **Deliverables** | Guests can open Progress from TopBar ⋯, browse sessions, open session detail, review mistakes, launch real practice flows |
| **Tests** | Vitest for aggregation helpers (stats, streaks, weak-item grouping); E2E specs for navigation + empty states + a played-session appearing in history |
| **Acceptance criteria** | `npm run verify` + `test:e2e:build` green; manual mobile check at 360/390px |
| **Risks** | Scope creep into pretty charts — hold the line (spec §8); reducer Screen union changes must keep `backAction` exhaustive |
| **Rollback** | Revert screens; history data harmlessly remains |
| **Handoff** | Phase 7 adds cloud source behind same UI. |

### Phase 5 — Google authentication

| | |
|---|---|
| **Objective** | Optional Google sign-in working end-to-end without breaking guest play. |
| **Prerequisites** | UX spec account screen; Supabase project active. |
| **Scope** | `utils/supabase/auth.ts`; `AccountScreen` real actions; `app/auth/callback/page.tsx`; env var presence guard in `createClient`; `onAuthStateChange` wiring in GameApp; sessionStorage `returnTo`; error/cancel handling. |
| **Out of scope** | Sync/migration (Phase 6), other providers, account deletion. |
| **Relevant files** | `utils/supabase/*`, `app/auth/callback/page.tsx`, `src/components/AccountScreen.tsx`, `app/components/GameApp.tsx`, `.env.example` docs |
| **Database impact** | none (auth schema managed by Supabase) |
| **Dependencies** | `@supabase/ssr`, `supabase-js` (installed); Google Cloud OAuth client (manual) |
| **Deliverables** | Sign in/out works on dev + prod domains; guest unaffected |
| **Tests** | E2E: account screen guest state; OAuth flow mocked or manual-verification checklist (real Google consent can't run in CI — document manual QA); unit: auth state reducer helpers |
| **Acceptance criteria** | Real Google sign-in succeeds on preview deploy; sign-out returns to guest; gameplay unaffected |
| **Risks** | OAuth redirect misconfig (Site URL/redirect allowlist); PKCE code exchange on static export — verify `createBrowserClient` handles `?code=`; mobile Safari ITP cookie issues (fallback localStorage storage adapter if needed) |
| **Rollback** | Remove menu entry/account screen; auth code inert |
| **Manual actions** | **User must**: create Google Cloud OAuth client, configure consent screen, add redirect URIs, enter Client ID/Secret in Supabase dashboard, whitelist callback URLs. Cannot be done by agent. |
| **Handoff** | Phase 6 needs `user.id` + session. |

### Phase 6 — Cloud sync & guest migration

| | |
|---|---|
| **Objective** | Local sessions/mistakes/save upload to Postgres idempotently; cloud→local pull for cross-device; conflict rules per AUTH doc. |
| **Prerequisites** | Phases 1,3,5 done. |
| **Scope** | `src/game/historySync.ts` (upload/pull/merge, injectable client); post-session auto-sync when authed; on-sign-in migration incl. owner-id guard; sync status UI in AccountScreen + offline banner; `pekok-owner-id` handling. |
| **Out of scope** | Realtime, background sync workers, field-level save merge. |
| **Relevant files** | `src/game/historySync.ts` + tests, `src/game/history.ts`, `GameApp.tsx`, `AccountScreen.tsx`, dashboard data hook (cloud+local merge) |
| **Database impact** | writes to the 3 tables under RLS |
| **Dependencies** | supabase-js; Phase 3 schema live |
| **Deliverables** | Sign-in migrates guest history; sessions sync after play; second device sees history; logout/login cycles safe |
| **Tests** | Vitest: merge/idempotency/conflict logic with mocked supabase client; E2E: limited (auth mocked); manual cross-device checklist |
| **Acceptance criteria** | Kill-mid-sync → retry completes without duplicates; account-switch guard works; offline play unaffected |
| **Risks** | Duplicate rows (mitigate: unique keys + upsert); wrong-account migration (owner-id guard); save blob LWW regressions (documented) |
| **Rollback** | Disable sync flag; cloud data remains but unused |
| **Handoff** | Phase 7 dashboard reads merged source. |

### Phase 7 — Dashboard cloud integration & polish

| | |
|---|---|
| **Objective** | Dashboard shows merged local+cloud data for authed users; sync status visible; account screen complete. |
| **Prerequisites** | Phases 4+6. |
| **Scope** | `useLearningHistory` cloud path (paginated fetch, cache to localStorage), merge/dedupe by client_session_id, pull-to-refresh/auto-refresh on open, sync pending indicators, account stats (cloud counts), sign-out confirm. |
| **Acceptance criteria** | Authed dashboard on second device shows same history; guest dashboard unchanged |
| **Risks** | Fetch volume — paginate 20/page, index-backed queries |

### Phase 8 — Mobile responsiveness & accessibility pass

| | |
|---|---|
| **Objective** | All new screens verified at 320–430px+, tablet, desktop, portrait/landscape; a11y audit. |
| **Prerequisites** | Phase 7. |
| **Scope** | Playwright viewport matrix (320/360/375/390/414/430 + Pixel 5 + iPhone 12 + tablet + desktop), overflow/clip/touch-target checks, reduced-motion, contrast, keyboard/screen-reader pass on new screens, safe-area. |
| **Acceptance criteria** | QA doc checklist green; no horizontal overflow anywhere |

### Phase 9 — Testing, security & performance hardening

| | |
|---|---|
| **Objective** | Full quality gates incl. RLS isolation tests, sync failure tests, performance budget. |
| **Scope** | Per `PEAKOK_QA_AND_ACCEPTANCE_PLAN.md`; RLS tests via Supabase MCP/SQL; bundle-size check (dashboard code-split? — evaluate `next/dynamic` for dashboard screens since they're not on critical path); history store size audit. |
| **Acceptance criteria** | All plan criteria met; `npm run verify` + `test:e2e:build` green |

### Phase 10 — Controlled release

| | |
|---|---|
| **Objective** | Production rollout with rollback plan. |
| **Scope** | Vercel env vars (already public keys — verify present), Supabase prod checklist, Google OAuth prod URLs (remove localhost), staged rollout (dashboard behind nothing — it's additive; auth is opt-in so risk is low), monitoring (Vercel analytics + Supabase logs), rollback doc. |
| **Manual actions** | OAuth prod config, env var verification, production migration already applied in Phase 3 |

---

## Dependency graph

```mermaid
graph TD
    P0[Phase 0 Baseline ✅] --> P1[Phase 1 Local history recording]
    P2docs[Phase 2 Specs approval] --> P1
    P1 --> P4[Phase 4 Guest history UI]
    P2db[Phase 2 Drizzle foundation] --> P3[Phase 3 Apply schema+RLS]
    P2db --> P3
    P3 --> P6[Phase 6 Cloud sync]
    P5[Phase 5 Google auth] --> P6
    P4 --> P7[Phase 7 Dashboard cloud]
    P6 --> P7
    P7 --> P8[Phase 8 Mobile/a11y]
    P8 --> P9[Phase 9 Test/security/perf]
    P9 --> P10[Phase 10 Release]
    P4 -.->|can parallel with| P2db
    P5 -.->|can parallel with| P2db
    P1 --> P5
```

Parallelizable: Phase 2 (Drizzle) ∥ Phase 4 groundwork after Phase 1; Phase 5 (auth UI) ∥ Phase 2/3. Sequential requirements: local record format (P1) before sync (P6); schema applied (P3) before sync writes; guest UI (P4) before cloud merge (P7) — never let UI depend on unverified data model.

## Phase requirement template (applies to every phase above)

Each phase table above already carries: objective, prerequisites, scope, out-of-scope, files, DB impact, dependencies, deliverables, tests, acceptance criteria, risks, rollback, manual actions, handoff. Cross-cutting rules:

- Run `npm run verify` before claiming any phase done; UI/gameplay changes also `npm run test:e2e:build`.
- Format only touched files (repo-wide Prettier migration is a separate decision).
- No commits/pushes unless the user asks; do not weaken existing tests.
- Supabase: read-only by default; migrations/RLS/policy changes need explicit approval each time.
- Never expose secrets; `DATABASE_URL`/`MIGRATION_DATABASE_URL` stay out of `NEXT_PUBLIC_*` and out of client bundles.

## Decision log (major architectural decisions)

| # | Decision | Rationale | Status |
|---|---|---|---|
| D1 | Dashboard = new `Screen` values inside GameApp, entry via TopBar ⋯ menu | Matches single-route architecture; inherits theme/save plumbing; no router needed | PROPOSED |
| D2 | `/auth/callback` as the only new route | OAuth redirect requires a URL | PROPOSED |
| D3 | Drizzle = schema+migrations only; browser uses Supabase JS/Data API | Static export forbids server Postgres | VERIFIED constraint |
| D4 | Drizzle migrations = canonical migration history; `todos` unmanaged | No existing migration history to conflict with | PROPOSED |
| D5 | `user_progress` = versioned jsonb blob with **server `revision` + deterministic merge** (supersedes timestamp LWW — Decision F) | Client clocks unreliable; optimistic concurrency is the correct primitive | APPROVED |
| D6 | Mistakes-only records → **item feedback records** (`incorrect_answer`/`timeout`/`self_grade_again`, nullable answers — Decision A) | Self-grades ≠ objective errors | APPROVED |
| D7 | Session identity = client-generated UUID (`client_session_id`) | Idempotent sync without server round-trips | APPROVED |
| D8 | Guest→account = union-merge events + `pekok-owner-id` guard + **account-scoped storage keys** (Decision G) | Append-only data has no true conflicts; account isolation prevents cross-account leakage | APPROVED |
| D9 | Type the Romaji gets new instrumentation (only mode with zero persistence); unanswered ≠ mistakes (Decision B) | Required for complete history without fabricating errors | APPROVED |
| D10 | Abandoned sessions recorded as `status:"abandoned"` via dispatch interception (Decision D) | Completes the picture; collapsed by default in UI | APPROVED |
| D11 | `session_item_feedback` gets composite FK `(session_id, user_id) → game_sessions(id, user_id)` (Decision E) | Relational ownership guarantee beyond RLS | APPROVED |
| D12 | `status` ∈ {completed, abandoned}; gameplay outcome in `end_reason` (Decision C) | A survival loss is a completed attempt | APPROVED |
| D13 | Study excluded from scored history; Learn deferred to v1.1 (Decision I) | No invented metrics for unscored activities | APPROVED |
| D14 | Aggregate accuracy = Σcorrect/Σanswered over objective modes only; self-grades labeled separately (Decision J) | Semantic accuracy | APPROVED |
| D15 | `orderRecallPool` mastery-sort bug confirmed — documented, NOT fixed in this feature | Out of scope; separate gameplay bug | DOCUMENTED |
