# PEAKOK Implementation Readiness Review

- **Purpose:** Phase 0 gate — verify the eight spec documents against source, resolve architectural gaps, and declare implementation readiness.
- **Date:** 2026-12-14
- **Status:** READY FOR IMPLEMENTATION (Phases 1+)

---

## 1. Document inventory

| Document | Status before review | Status after review |
|---|---|---|
| `PEAKOK_GAME_MODE_INVENTORY.md` | VERIFIED | VERIFIED — no changes needed |
| `PEAKOK_GAME_HISTORY_SPECIFICATION.md` | PROPOSED | UPDATED — Decisions A, C, H, I, J applied |
| `PEAKOK_LEARNING_DASHBOARD_UX_SPEC.md` | PROPOSED | APPROVED — adopted as UX baseline |
| `PEAKOK_DATABASE_AND_DRIZZLE_SCHEMA.md` | PROPOSED | UPDATED — Decisions E, F applied (`session_item_feedback`, composite FK, revision) |
| `PEAKOK_AUTH_AND_SYNC_ARCHITECTURE.md` | PROPOSED | UPDATED — Decisions F, G, H applied |
| `PEAKOK_IMPLEMENTATION_ROADMAP.md` | READY | UPDATED — phase gates aligned with master prompt |
| `PEAKOK_QA_AND_ACCEPTANCE_PLAN.md` | PROPOSED | UPDATED — new test cases for feedback taxonomy/RLS/revision |
| `PEAKOK_OPEN_QUESTIONS_AND_DECISIONS.md` | BLOCKED on input | UPDATED — mandatory decisions resolved; external items remain |

## 2. Source-code verification results

| Claim | Verified |
|---|---|
| `AppState.answers` / `mistakes` accumulate `AnswerRecord`s; cleared by `clearRoundFields` | ✅ `reducer.ts:240`, `types.ts:300-301` |
| `roundId` increments per `freshRound`; `processedRound` ref guards once-per-round writes in `GameApp.tsx:249-292` | ✅ |
| Save key `pekok-save-v1` | ✅ `save.ts:5` |
| Speedrun/Survival/Flashcards share `appReducer`; Type the Romaji has local `typerReducer` in `TypeRomajiScreen.tsx` | ✅ |
| Custom-set IDs are UUIDs (`newCustomSetId` → `crypto.randomUUID()`) | ✅ `customSets.ts` |
| Supabase client is browser-only `createBrowserClient` | ✅ `utils/supabase/client.ts` |
| Static export `output: "export"` | ✅ `next.config.ts` |
| No per-game URLs; navigation = `screen` state | ✅ |
| Flashcard flip "Again" produces `chosen:"Again"`, `isCorrect:false` — indistinguishable from a wrong typed answer in `mistakes` | ✅ `reducer.ts:743` — **motivates Decision A** |
| Typer wrong input silently rejected; no wrong-answer events exist | ✅ `typerReducer` `answer` action + `isAcceptedRomajiAnswer` gate |

## 3. Cross-document inconsistencies found & resolved

1. **Mistake taxonomy collision** — history spec treated flashcard self-grade "Again" and objective wrong answers as the same record. Resolved by Decision A: `session_item_feedback` with `feedback_kind ∈ {incorrect_answer, timeout, self_grade_again}` and nullable `chosen`/`correct_answer`.
2. **Status semantics** — spec used `completed|failed|abandoned`; a survival loss is a completed attempt. Resolved by Decision C: `status ∈ {completed, abandoned}` + explicit `end_reason`.
3. **Table name** — `session_mistakes` renamed to `session_item_feedback` everywhere (DB doc, auth doc, roadmap, QA).
4. **Weak relational ownership** — `session_mistakes` had independent `user_id` FK only. Resolved by Decision E: composite FK `(session_id, user_id) → game_sessions(id, user_id)` + `UNIQUE(id, user_id)` on `game_sessions`.
5. **Timestamp-based conflict resolution** — `client_updated_at` LWW replaced by server-managed `revision` integer + optimistic concurrency (Decision F).
6. **Single global local cache** — replaced by guest keys + account-scoped keys `pekok-user:<id>:*` (Decision G).
7. **Env var contradiction** — DB doc proposed both `DATABASE_URL` (transaction pooler) and `MIGRATION_DATABASE_URL`; master prompt restricts to `MIGRATION_DATABASE_URL` only (session pooler :5432 or direct). No transaction-mode URL configured.
8. **`orderRecallPool` suspected bug — CONFIRMED REAL** (see §5).

## 4. Mandatory decisions applied (from master prompt)

| Decision | Resolution |
|---|---|
| A — feedback taxonomy | `session_item_feedback`; kinds `incorrect_answer`/`timeout`/`self_grade_again`; nullable answer fields |
| B — typer | records answered/unanswered/end reason only; no fabricated mistakes; wrong-keystroke telemetry deferred |
| C — status/end reason | `completed`/`abandoned` + `end_reason` enum per mode |
| D — abandoned sessions | recorded on explicit exit via dispatch interception before `clearRoundFields`; `pagehide` best-effort only |
| E — ownership | composite FK + unique `(id, user_id)`; RLS kept as second layer |
| F — progress conflicts | `user_progress.revision` integer, optimistic concurrency, deterministic merge, retry |
| G — account storage | `pekok-save-v1`/`pekok-history-v1` stay guest; `pekok-user:<uid>:save:v1` / `:history:v1` per account; `pekok-owner-id` guard |
| H — local/cloud parity | local embeds `feedback[]` in session; cloud normalizes; UUID idempotency keys |
| I — scope | 4 scored modes only; Study excluded; Learn deferred to v1.1 |
| J — statistics | mode-specific metrics; aggregate accuracy = total correct / total objectively answered; self-grades never mixed into objective accuracy |

## 5. Newly discovered issue (documented, NOT fixed in this feature)

**`orderRecallPool` weakest-first ordering is defeated by re-shuffling** (`src/game/flashcards.ts:314-330`). The pool is `shuffle`d, sorted by mastery ascending, then the `while` loop pushes `shuffle(ordered)` copies and slices to target — the final selection is a random subset, not weakest-first. This contradicts the function's own docstring. Filed as a separate gameplay bug; a regression test should be added when fixed. Out of scope for history work (behavior unchanged).

## 6. Remaining blockers (external, non-code)

- Google Cloud OAuth client + Supabase provider config + redirect allowlist (manual, user).
- `MIGRATION_DATABASE_URL` credential for `drizzle-kit migrate` (user supplies; generate/check work without it).
- Production migration apply — gated on explicit approval.
- Playwright baseline count: only 2 spec files exist (`flashcards`, `vocab-opposites`); the "105 tests" figure is stale — real count verified at test run.

## 7. Readiness status

**READY.** Phase 1 (local history) has no external dependencies and begins immediately. Phases 3–5 have documented manual prerequisites but all code can be written and unit-tested locally.
