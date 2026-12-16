# Product Implementation Roadmap

- **Date:** 2026-12-15
- **Status:** IN PROGRESS — Phases 0–2 implemented 2026-12-15; Multiplayer v1 + configurable v1.1 **deployed to production 2026-12-16** (commit `7ae250a`, migrations 0008/0009 applied, rooms-api v12 ACTIVE, Vercel READY); see `IMPLEMENTATION_PROGRESS.md`
- **Companion docs:** `PRODUCT_DISCOVERY_AND_CURRENT_STATE.md`, `ADMIN_AND_PLAYER_EXPERIENCE_SPEC.md`, `PROFILE_AND_THREE_DOT_MENU_UX_SPEC.md`, `MULTIPLAYER_*` docs, `PRODUCT_DECISIONS_AND_OPEN_QUESTIONS.md`

---

## Phase 0 — Current-state audit & product decisions

> **Status: COMPLETE (2026-12-15).** Decisions resolved in `PRODUCT_DECISIONS_AND_OPEN_QUESTIONS.md`; Realtime spike executed — results in `MULTIPLAYER_TECHNICAL_ARCHITECTURE.md` §6.

- **Objective:** Lock the decisions in `PRODUCT_DECISIONS_AND_OPEN_QUESTIONS.md`; verify prod schema details flagged "Unknown" (game_mode CHECK constraint, Realtime private-channel RLS approach).
- **Prerequisites:** none.
- **Expected changes:** docs only + a read-only Realtime spike (throwaway test, not committed).
- **DB:** none. **Backend:** none.
- **Security:** confirm private-channel authorization pattern works on this project (disallow public access + `realtime.messages` policies).
- **Tests:** spike script verifying two clients can join a private channel with membership-based RLS.
- **Acceptance:** every "Decision required" item has an owner + answer, or is explicitly Deferred.
- **Risks:** Realtime private channels may require config not available on free tier → fallback = presence-less design or public channel + unguessable topic (weaker; document trade-off).
- **Out of scope:** any feature code.
- **DoD:** decision table updated; spike results recorded.

## Phase 1 — Admin/player navigation polish

> **Status: COMPLETE (2026-12-15).** Admin Dashboard menu item (post-`useIsAdmin` resolution) + explicit "Back to Osup" on the admin screen; `exitToLobby` reused; E2E in `tests/menu.spec.ts`.

- **Objective:** Implement `ADMIN_AND_PLAYER_EXPERIENCE_SPEC.md` — rename menu item to "Admin Dashboard", add "Back to Osup" in admin screens, keep everything else identical.
- **Prerequisites:** Phase 0 decisions on labels.
- **Files:** `src/components/TopBar.tsx`, `src/components/admin/*` (back CTA), `app/components/GameApp.tsx` (only if new action needed — likely reuse `exitToLobby`), `app/globals.css`, `tests/*.spec.ts`.
- **DB/Backend:** none.
- **Security:** unchanged — `useIsAdmin` hint + Edge Function authority preserved.
- **Tests:** unit (reducer nav if touched) + E2E: admin sees item post-resolution, enters dashboard, returns to lobby, session persists; non-admin/guest never see it.
- **Acceptance:** all criteria in admin spec §7.
- **Risks:** minimal — pure navigation.
- **Out of scope:** role switching, admin writes, new admin features.
- **DoD:** `npm run verify` + `npm run test:e2e:build` green; docs updated.

## Phase 2 — My Profile & menu UX

> **Status: COMPLETE (2026-12-15).** Grouped menu (Account / Preferences / References), "My Profile" menu entry reusing the `account` screen (identity card, sync status, sign-in/out), `user_profiles` table not created (deferred — no editing approved).

- **Objective:** Implement `PROFILE_AND_THREE_DOT_MENU_UX_SPEC.md` — grouped menu, My Profile entry, profile screen IA (identity + sync status + actions).
- **Prerequisites:** Phase 1 (menu structure settles first); decision on "My Profile" vs "Account" label.
- **Files:** `src/components/TopBar.tsx`, `AccountScreen.tsx` (rename/restructure), possibly new `ProfileScreen.tsx`, `src/game/historySync.ts` (expose sync status), `app/globals.css`, tests.
- **DB:** optional `user_profiles` table — **only if** display-name/avatar customization is approved (Decision required); v1 can ship without it.
- **Backend:** none required for v1 profile.
- **Security:** never write user-editable names into Google-managed `raw_user_meta_data`.
- **Tests:** menu grouping per auth state; profile renders guest/user/admin correctly; sync status states; E2E across viewports/themes.
- **Acceptance:** spec §9 criteria.
- **Risks:** scope creep into full settings page — keep v1 to identity+sync+actions.
- **Out of scope:** avatar uploads, display-name editing (unless decided), notification settings.
- **DoD:** verify + e2e green; docs updated.

## Phase 3 — Multiplayer MVP product design finalization

- **Objective:** Convert brainstorm into a build-ready spec: final mode choice, win condition, room sizes, guest identity, reconnect policy.
- **Prerequisites:** Phase 0.
- **Expected changes:** docs only.
- **DoD:** `MULTIPLAYER_*` docs have zero unresolved blockers for Phase 4.

## Phase 4 — Multiplayer foundation (rooms, presence, auth of rooms)

- **Objective:** `rooms-api` Edge Function + `multiplayer_*` tables + RLS + private Realtime channel join; create/join/leave/lobby works end-to-end with no gameplay yet.
- **Prerequisites:** Phase 3; migration approval (production DB write — explicit user authorization required per AGENTS.md Supabase safety).
- **Files:** `supabase/functions/rooms-api/index.ts`, `drizzle/schema.ts` + migrations, `src/game/multiplayer/*`, `src/components/Multiplayer*`, `app/components/GameApp.tsx`, `app/globals.css`, tests.
- **DB:** new tables per `MULTIPLAYER_DATA_MODEL_AND_SECURITY.md`.
- **Backend:** new Edge Function (service role, per-request validation, audit logging — reuse admin-api patterns).
- **UI:** create/join forms, waiting lobby, invite link copy.
- **Security:** passcode hashing, rate limits, token-scoped guest identity, RLS as spec'd.
- **Tests:** unit (code gen, settings validation, state machine) + E2E (create→join→lobby with two browser contexts) + RLS tests.
- **Acceptance:** two clients reach shared lobby; invalid code/passcode/full-room errors; guests work without sign-in.
- **Risks:** Realtime private-channel auth complexity; free-tier limits.
- **Out of scope:** actual question gameplay, results persistence to game_sessions.
- **DoD:** lobby usable in production build; audit log rows written for room actions.

## Phase 5 — Invite & lobby polish

- **Objective:** `?room=` link flow, passcode UX, ready states, host transfer, lobby edge cases (full/expired/invalid rooms), mobile invite flow.
- **Prerequisites:** Phase 4.
- **DoD:** all lifecycle-doc §3 flows demonstrable; error states designed and tested.

## Phase 6 — First multiplayer game (speedrun race)

- **Objective:** Seeded shared question stream + independent answering + live standings + finish detection.
- **Prerequisites:** Phase 5; **engine work**: seeded deterministic ordering in `buildQuestions` (or wrapper) — verify and test same-seed determinism.
- **Files:** `src/game/multiplayer/match.ts`, `client.ts`, new `mpGame` screen components, reducer additions if needed (new `Screen` members are additive).
- **DB:** `multiplayer_matches` writes via function.
- **Backend:** `match_starting`/`submit_result` actions; result validation.
- **UI:** in-match HUD (question, own progress, live standings), results screen.
- **Security:** answer validation, score bounds, no cross-player writes.
- **Tests:** determinism unit tests (same seed → same questions), two-client E2E race, disconnect/reconnect E2E, clock-skew sanity.
- **Acceptance:** full race completes; standings correct; reconnect resumes; cheats bounded by server validation.
- **Risks:** determinism bugs → desynced games; mitigate with seeded-shuffle tests + `room_state` resync.
- **Out of scope:** other modes, chat, spectating, teams.
- **DoD:** playable match in prod build between two browsers/devices.

## Phase 7 — Results & personal history integration

- **Objective:** `submit_result` → `game_sessions` rows for authed players; mp badge in History; admin visibility (GAME_MODES allowlist update); solo-stat isolation verified.
- **Prerequisites:** Phase 6.
- **DB:** possible `game_sessions` CHECK/variant update — migration approval needed.
- **Backend:** `admin-api` allowlist update (redeploy function — user-authorized).
- **Tests:** solo stats unchanged after mp games; admin sees mp sessions; history grouping correct.
- **DoD:** mp history visible to player + admin; mastery policy decision implemented.

## Phase 8 — Reliability & expansion

- **Objective:** Reconnect hardening, abuse prevention (rate limits tuned), room cleanup jobs (pg_cron or scheduled function), rematch, additional modes (typer race, co-op survival), spectator.
- **Prerequisites:** Phase 7 + production usage data.
- **DoD:** per-feature specs written before each expansion; no scope creep into Phase 6.

## Dependency graph

```mermaid
flowchart LR
    P0[Phase 0: decisions+spike] --> P1[Phase 1: admin nav]
    P0 --> P3[Phase 3: mp design final]
    P1 --> P2[Phase 2: profile/menu]
    P3 --> P4[Phase 4: rooms foundation]
    P4 --> P5[Phase 5: invite/lobby]
    P5 --> P6[Phase 6: first game]
    P6 --> P7[Phase 7: history/results]
    P7 --> P8[Phase 8: reliability/expansion]
```

Phases 1–2 (player/admin UX) and 4–8 (multiplayer) are **independent tracks** after Phase 0 — they can interleave.

## Standing rules for every implementation phase

- `npm run verify` before done; `npm run test:e2e:build` for UI/gameplay changes.
- No production DB writes, Edge Function deploys, or env changes without explicit user authorization (AGENTS.md).
- Preserve uncommitted work; commit hygiene per repo conventions.
- Update `IMPLEMENTATION_PROGRESS.md` + relevant docs when a phase lands.
