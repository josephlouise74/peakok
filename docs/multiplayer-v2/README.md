# PEKOK Multiplayer v2 — Documentation Hub

> **Mandatory reading for any AI coding agent:** before changing multiplayer code,
> read this file, `CURRENT_STATE.md`, `PRODUCT_DECISIONS.md`, and the phase
> documents for the phase you are implementing. Older docs in `docs/`
> (`MULTIPLAYER_*.md`) describe v1/v1.1 — they are accurate as of 2026-12-16 but
> this package is the authoritative v2 source.

## What Multiplayer v2 is

An experience overhaul of the existing, deployed PEKOK multiplayer system —
**not a rebuild**. Five objectives:

1. Improve Speedrun Quiz gameplay UX.
2. Improve Type Romaji gameplay UX.
3. Add a server-authoritative, idempotent **player surrender** system.
4. Redesign post-match **Results / Match Summary** (finishers vs. DNF).
5. Improve room → rematch → ready lobby flow.

Plus a **specification-only** design for a future mode, **Survival Challenge**
(not implemented in this milestone).

## Current deployed capabilities (verified 2026-12-16, main @ 10cb843)

- Rooms: create/join/invite links/codes/passcodes, anon + authed guests, host/member roles, max 8 players, ready gate (`requireReady`), room preview, recent rooms.
- Modes: `speedrun` (multiple choice) and `typeRomaji` (typed romaji), over hiragana/katakana/basic kana/dakuten/handakuten/yōon rows and JLPT N5 kanji selections.
- Server-generated canonical questions + private answer keys snapshotted per match.
- Server-authoritative answers via `submit_mp_answer` / `submit_mp_typed_answer` RPCs (service-role only), with a legacy TS fallback in `rooms-api`.
- Live standings via private Realtime broadcast + 10 s `room_state` poll reconciliation.
- Match history, room archives, per-question review, mistakes→practice, personal stats.
- Rematch: any member can reset a `completed` room to `waiting`.

## What v2 is changing

- New terminal match-player state **`surrendered`** (distinct from `finished`/`forfeited`).
- DNF-aware finalization: only real finishers get official placements.
- Finished/waiting and surrendered spectator views during live play.
- Results redesign: personal header, standings + "Did Not Finish" section, performance, learning review.
- Surrender dialog + read-only post-surrender state.

## Architecture (one paragraph)

Next.js 16 **static export** SPA → `utils/supabase/client.ts` browser client →
`rooms-api` Edge Function (service role; 19 actions) → Postgres
(`multiplayer_*` tables) + private Realtime channels per room. Pure game logic
in `src/game/` (`mpQuestions.ts` bundled into `mp-engine.js` for the function).
Full details: `TECHNICAL_ARCHITECTURE.md`, `API_AND_REALTIME_CONTRACTS.md`.

## Key files

| Area               | Path                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------- |
| Edge Function      | `supabase/functions/rooms-api/index.ts` (+ `mp-engine.js` bundle)                                             |
| Answer RPCs        | `supabase/migrations/2026121612000{0,1}_*.sql` (earlier migrations applied out-of-repo)                       |
| API client         | `src/game/mpApi.ts`                                                                                           |
| Question engine    | `src/game/mpQuestions.ts`                                                                                     |
| Main screen        | `src/components/multiplayer/MultiplayerScreen.tsx` (~1.9k lines; views: home/create/join/lobby/match/results) |
| Results components | `src/components/multiplayer/MpMatchResults.tsx`, `MpHistoryScreen.tsx`                                        |
| E2E                | `tests/multiplayer.spec.ts`, `mp-history.spec.ts`, `lobby-layout.spec.ts`                                     |

## Phase order

| #   | Phase                                    | Status                               |
| --- | ---------------------------------------- | ------------------------------------ |
| 00  | Discovery & current-state audit          | VERIFIED LOCALLY                     |
| 01  | Product specification & decisions        | VERIFIED LOCALLY                     |
| 02  | Player lifecycle & surrender             | IMPLEMENTED LOCALLY (REVIEWED)       |
| 03  | Live gameplay experience                 | IMPLEMENTED LOCALLY                  |
| 04  | Results & post-match UX                  | IMPLEMENTED LOCALLY                  |
| 05  | Rematch & lobby experience               | IMPLEMENTED LOCALLY                  |
| 06  | Survival Challenge spec (deferred impl.) | SPEC COMPLETE — IMPL DEFERRED        |
| 07  | Integration & regression testing         | IMPLEMENTED LOCALLY                  |
| 08  | Release readiness                        | AUDIT COMPLETE — NO-GO pending gates |

See `IMPLEMENTATION_ROADMAP.md` and `IMPLEMENTATION_STATUS.md` for the live
tracker. Phase docs live in `phases/`.

## Rules for future agents

- Verify against real code/DB before trusting any doc; update the doc when reality differs.
- Never apply migrations, deploy functions, or deploy frontend without explicit release authorization.
- Do not commit or push unless asked.
- Statuses: `PLANNED` / `IN PROGRESS` / `IMPLEMENTED LOCALLY` / `VERIFIED LOCALLY` / `DEPLOYED` / `BLOCKED` / `DEFERRED` / `SPECIFICATION COMPLETE — IMPLEMENTATION DEFERRED`.
