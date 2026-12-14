# PEAKOK QA & Acceptance Plan — History, Dashboard, Auth & Sync

- **Purpose:** Complete future testing strategy for the feature set. Defines required tests, security validation, performance budgets, and release gates.
- **Status:** APPROVED — Decisions A–J applied 2026-12-14; executes during implementation phases.
- **Related:** `PEAKOK_IMPLEMENTATION_ROADMAP.md`, `PEAKOK_GAME_HISTORY_SPECIFICATION.md`, `PEAKOK_AUTH_AND_SYNC_ARCHITECTURE.md`

---

## 1. Test layers & existing infrastructure

| Layer | Tool | Location | Notes |
|---|---|---|---|
| Unit | Vitest 5, node env | `src/**/*.test.ts` | Game logic must stay framework-free; history builders/sync-merge are pure → test directly |
| E2E | Playwright vs `out/` static export | `tests/*.spec.ts` | Projects: Desktop Chrome/Firefox/Safari, Pixel 5, iPhone 12. Run `npm run test:e2e:build` |
| DB/RLS | Supabase MCP `execute_sql` + manual two-session checks | — | No test framework for RLS; scripted SQL assertions |
| Auth | Manual OAuth checklist + mocked `onAuthStateChange` in unit tests | — | Real Google consent cannot run in CI |

**Rule:** the existing suite must not be weakened or deleted. New specs are additive files (e.g., `tests/history.spec.ts`, `tests/dashboard.spec.ts`, `tests/auth.spec.ts`).

## 2. Game tracking tests (Phase 1)

Per mode — only applicable mechanics:

**speedrun (deck + each variant: pack, customSet, weak, listening)**
- Session created on `freshRound`; `sessionId` stable per roundId; `restartRound` produces a NEW sessionId and does not double-write the previous.
- Correct answer → score/combo/accuracy fields correct; incorrect → mistake record with chosen/correct/kind/responseMs.
- Listening questions record `listen` context in snapshot.
- Pool-restricted variants record pool descriptor + questionKind + choiceCount.
- Completion → status `completed`, durationMs ≈ elapsedMs.
- Mid-round `exitToLobby`/`restartRound` → `status:"abandoned"`, `endReason:"explicit_exit"` with partial feedback (Decision D).

**survival**
- End reasons: `target_reached` (15 correct), `out_of_lives`, `pool_exhausted` — each recorded distinctly with `status:"completed"`.
- livesRemaining, configured lives, ramp config, timerMs, pool choice captured.
- Timeout answers → mistake with `isTimeout:true`, `chosen:"Time's up!"`.
- 1/3/5-life configs all record correctly.

**typeRomaji**
- Session on start; endReason completed/timedOut/gaveUp.
- score = answered count; unansweredIds captured; durationMs = timeUsed.
- Wrong keystrokes do NOT create mistakes (documented limitation).
- Pause/resume doesn't corrupt timing.

**flashcards**
- flip mode: self-grade Again → `feedback_kind:"self_grade_again"` with `chosen NULL`; Got it → no feedback record.
- type mode: wrong submit → `feedback_kind:"incorrect_answer"` with raw typed text in `chosen`; `question_kind` via recallTextKind.
- Self-grade events must NEVER render as objective wrong answers and must not count toward objective accuracy (Decision J).
- mixed deck: per-answer originDeckId preserved; config snapshot includes deckId:"mixed".
- poolFilter/customSetId/questionKind/sessionSize/challengeMode/autoSpeak all in config.

**learn (if included)**
- cardsReviewed counts queue position; Again re-queue handling correct.

**Store tests**
- `pekok-history-v1` sanitize-on-load (corrupt JSON, wrong shapes, huge arrays).
- Cap/trim FIFO at ~200 sessions.
- Quota-error path doesn't throw into gameplay.
- `sessionId` uniqueness across rapid restarts.

## 3. History & dashboard tests (Phases 4,7)

**Data/display**
- Empty states: no sessions; sessions but no mistakes; filtered-empty.
- One session / many sessions / mixed modes / mixed decks / long history (200+).
- Missing optional metrics render gracefully (null score, null lives).
- Mistake rows: dataset lookup hit AND miss (snapshot fallback).
- Timezone correctness: "Today/Yesterday" grouping across DST edge (use fixed `now` injection where possible).
- Streak calculation: gaps, today-not-played-yet, single session.
- Per-mode session detail layouts render correct sections (survival endReason banner, typer unanswered list, flashcard config recap).
- "Practice missed" buttons appear ONLY where a real dispatch exists; each launches the correct flow (verify landing screen + pool size).

**Navigation**
- TopBar ⋯ → Progress reachable from every screen; back chain progress→lobby correct; Esc behavior consistent.
- No dashboard entry interrupts an active round (menu available but round HUD unaffected).

## 4. Authentication tests (Phase 5)

- Guest: account screen shows sign-in CTA; gameplay 100% functional with Supabase env vars absent (simulate by unsetting in a build — verify no crash; `createClient` must not throw on import).
- OAuth happy path (manual): sign in → callback → land on `/` → account shows email → sign out → guest state.
- Cancellation: close Google tab / deny → return as guest, no error wall.
- Error param on callback → inline error + retry.
- Session persistence: reload stays signed in; new tab shares session (cookie storage).
- Token refresh: expiry handled by supabase-js (manual/long-session check).
- Account switching guard: sign in account B on device with account A's `pekok-owner-id` → warning, no auto-merge.
- `returnTo` sessionStorage returns to dashboard after OAuth.

## 5. Sync & data tests (Phase 6)

**Idempotency**
- Upload same session twice → single row (unique `(user_id, client_session_id)`).
- Retry after mid-feedback failure → no duplicates, no orphans blocking re-upload; existing remote session still gets its real `id` returned and missing feedback uploaded (Decision H).
- `client_feedback_id` uniqueness within session.
- Session marked `syncedAt` locally ONLY after session+feedback confirmed.

**Conflict**
- Guest-empty + cloud-data → no overwrite (owner guard / empty-cloud check).
- Both-have-data → union sessions; `user_progress` via **server `revision` optimistic concurrency** — stale `base_revision` rejected, merge+retry; `client_updated_at` never decides (Decision F).
- Two devices same account → converged state after sync both ways.
- Logout → guest keys active again; account keys + cloud preserved; sign back in → no duplication (Decision G).
- Account B sign-in on device with account A's `pekok-owner-id` → explicit choice, no auto-merge.

**RLS isolation (scripted SQL via MCP)**
- User A cannot select/insert/update/delete User B's rows in all 3 tables.
- `anon` role: zero access.
- Insert with mismatched `user_id` vs `auth.uid()` → rejected.
- Feedback row referencing another user's session → rejected by composite FK `(session_id, user_id)` even if RLS bypassed (Decision E) — verify at DB level.
- Cascade: delete auth user → all rows gone (test on a throwaway user, not real).

**Offline/resilience**
- Airplane-mode play → sessions queue; reconnect → sync completes.
- Sync failure → retry on next trigger; gameplay never blocked.
- Project paused → graceful "sync unavailable" (simulate by pointing env at dead URL in a test build).

## 6. Responsive & accessibility tests (Phase 8)

Viewport matrix (Playwright `page.setViewportSize` or projects):

| Width | Represents |
|---|---|
| 320 | smallest supported phones |
| 360 | common Android |
| 375 | iPhone mini/SE |
| 390 | iPhone 14/15 |
| 414 | Plus/Max |
| 430 | Pro Max |
| Pixel 5 / iPhone 12 projects | real device emulation (existing) |
| 768 | tablet portrait |
| 1024/1440 | desktop |

Per screen (progress, history, session detail, mistakes, account, auth callback, OAuth interstitial copy):

- No horizontal overflow (`document.documentElement.scrollWidth <= innerWidth`).
- No clipped text (spot-check long English meanings, kanji labels).
- Touch targets ≥44px on all interactive elements.
- No hover-only affordances.
- Filter chips scroll horizontally without wrapping breakage.
- Session detail two-column only ≥1024px; stacked below.
- Safe-area padding present (`env(safe-area-inset-bottom)`).
- Reduced-motion: no essential animation.
- Contrast: mistake "you answered" vs "correct" distinguishable without color (icon + text).
- Focus order sane on account screen; OAuth button keyboard-accessible.
- Console: zero errors on all new screens.

## 7. Performance budget

- Dashboard screens are client-rendered over local arrays — first paint <100ms local; cloud fetch paginated 20/page.
- `useLearningHistory` aggregation (streaks, weak items) memoized; test with 200 sessions × ~15 mistakes perf sanity (<50ms compute — assert in unit test with generated fixture).
- Bundle: dashboard screens are below-the-fold features — evaluate `next/dynamic` import in GameApp so initial `/` bundle doesn't grow (decision at Phase 7; measure before/after).
- History localStorage write: single JSON write per session; cap enforced.
- No N+1 cloud queries: session detail fetches session + its mistakes in ≤2 requests (or embedded — prefer mistakes fetched by `session_id` index).

## 8. Security checklist (Phase 9 gate)

- [ ] No `DATABASE_URL`/`MIGRATION_DATABASE_URL`/service keys in repo, `.env.example` (placeholders only), client bundle, or `NEXT_PUBLIC_*`.
- [ ] `drizzle`/`postgres` imports absent from `app/` and `src/components/` (grep + lint rule).
- [ ] RLS enabled + policies verified on all 3 tables.
- [ ] Google OAuth: basic scopes only; no Gmail scopes; consent screen configured.
- [ ] No secrets in docs/screenshots/logs.
- [ ] `snapshot` jsonb contains no PII.
- [ ] Rate limiting: rely on Supabase defaults; document accepted abuse model (self-harm only).
- [ ] `npm audit` clean at release.

## 9. Release gates (Phase 10)

- [ ] `npm run verify` green; `npm run test:e2e:build` green on CI.
- [ ] Production migration applied + verified (tables, RLS).
- [ ] Google OAuth production URLs configured; localhost entries removed.
- [ ] Vercel env vars present (`NEXT_PUBLIC_SUPABASE_*` — already required today).
- [ ] Manual smoke on production domain: guest play → session recorded → sign in → migration → second-device check (or incognito).
- [ ] Rollback plan documented: feature is additive — rollback = revert deploy; cloud data orphaned but harmless; DB tables can remain (no destructive rollback needed unless required).
- [ ] Monitoring: Vercel runtime errors + Supabase logs reviewed post-launch; sync failure rate observable via client-side counter (console) — no analytics SDK added without approval.

## 10. Manual QA script (human checklist)

1. Fresh guest: play speedrun → finish → reload → Progress shows session + mistakes.
2. Play survival to death → session shows "Out of hearts" + lives remaining.
3. Typer run → history shows answered count + end reason.
4. Flashcards mixed deck type-mode → mistakes show typed vs accepted.
5. Exit mid-round → abandoned session recorded (if approved).
6. Sign in with Google → guest history migrates → dashboard shows cloud counts.
7. Sign out → play more → sign in → new sessions appended, no dupes.
8. Second browser/incognito signed into same account → sees synced history.
9. Different account on same device → owner-guard warning, no auto-merge.
10. Offline: enable airplane mode → play → reconnect → sync completes.
11. Mobile 360px: all dashboard screens usable one-handed.
12. `/supabase-demo` still works; `todos` untouched.
