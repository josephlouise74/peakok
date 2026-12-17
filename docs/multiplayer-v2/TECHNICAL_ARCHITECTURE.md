# TECHNICAL_ARCHITECTURE — Multiplayer v2 (as built + planned deltas)

## As-built (verified 2026-12-16)

```mermaid
flowchart TB
  subgraph Client["Browser — static export SPA"]
    MS["MultiplayerScreen.tsx<br/>views: home/create/join/lobby/match/results"]
    API["src/game/mpApi.ts"]
    MQ["src/game/mpQuestions.ts<br/>(bundled → mp-engine.js)"]
  end
  SB["supabase-js browser client<br/>anon auth for guests"]
  RAF["rooms-api Edge Function<br/>service role, 19 actions"]
  DB[("Postgres: multiplayer_* tables<br/>+ RPCs submit_mp_answer /<br/>submit_mp_typed_answer")]
  RT["Supabase Realtime<br/>private channel per room_id"]

  MS --> API --> SB
  SB -->|functions.invoke| RAF --> DB
  SB <-->|broadcast/presence| RT
  RAF -->|post-commit broadcast w/ caller JWT| RT
  RAF -.->|import| MQ
```

### Authority model

- **Postgres = truth.** All durable transitions via `rooms-api` (service role)
  or the two security-definer RPCs (service-role EXECUTE only).
- **Realtime = events.** Private per-room channel; server broadcasts
  `standings`/`match_start`/`match_end` after commit; clients apply
  monotonically by payload `t`; 10 s `room_state` poll reconciles.
- **Clients never write** room/match/answer rows; guests have zero direct
  PostgREST access to multiplayer tables.
- **Answer keys** live only in `multiplayer_matches.answer_key` (private) +
  server-side engine; clients receive sanitized `questions`.

### Scoring

`speedrunPoints(responseMs)` with 250 ms floor; correctness judged server-side
(RPC) against `answer_key`; typed answers normalized trim+lowercase+
non-alphanumeric-collapse (parity with `normalizeRecallText`).

## Planned v2 deltas (Phase 02 — see phase doc for detail)

1. New match-player terminal status `surrendered` (migration adding allowed
   value / relaxing CHECK; additive only).
2. New `rooms-api` action `surrender_match` → likely a third security-definer
   RPC `surrender_mp_match` for atomicity (mirror answer RPC invariants:
   membership, in_progress, `status='active'` guard, conditional update) OR a
   careful TS path if RPC proves unnecessary — decide in Phase 02 after
   inspecting locking. **Recommendation: RPC** so the terminal-state check and
   the answer RPCs serialize on the same row.
3. `finalizeMatch` change: official `rank` only among `finished` players;
   DNF rows (`surrendered`, `forfeited`) get `rank = null` and are excluded
   from win/podium stats inputs. Must update `my_stats`/`my_matches` SQL if it
   counts ranks.
4. New sanitized broadcast event or extended `standings` payload carrying
   per-player status (`surrendered`/`finished`/`active`) so live standings can
   label states — check current `publicStandings` shape first.
5. Frontend: new view states inside existing `match` view (finished-waiting,
   surrendered-spectate) + surrender dialog; results view split into sections.
   Prefer extracting focused components from `MultiplayerScreen.tsx` rather
   than growing it.

## Non-goals

- No new room system, question generator, scoring engine, history system, or
  auth path.
- No SSR/API routes/middleware (static export constraint stands).
- Survival Challenge is spec-only — specification complete in
  `phases/PHASE-06-SURVIVAL-CHALLENGE-SPECIFICATION.md` (elimination mode on the
  shared question sequence; needs one migration + RPC branches + UI states;
  open decisions D-S1–D-S10 await product sign-off before any implementation).
