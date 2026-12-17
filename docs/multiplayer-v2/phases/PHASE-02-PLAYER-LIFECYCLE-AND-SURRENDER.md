# PHASE 02 — PLAYER LIFECYCLE AND SURRENDER SYSTEM

**Status:** REVIEWED LOCALLY (migration written but NOT applied; surrender
RPC path returns `unavailable` until migration deploys; e2e pending)

## Objective

Server-authoritative, idempotent surrender + DNF-aware finalization.

## Verified current behavior

- Match-player statuses: `active → finished | forfeited` (forfeited only at
  `finalizeMatch`). No `surrendered`.
- `handleFinishMatch` early-exit writes `finished` (the defect surrender fixes).
- Answers go through `submit_mp_answer` / `submit_mp_typed_answer` RPCs
  (security definer, service-role only) with a TS legacy fallback.
- Auto-finalize triggers when no `active` players remain (RPC path checks
  `pending_active`; legacy/finish paths check `every(status !== 'active')`).

## Intended behavior

```mermaid
stateDiagram-v2
  [*] --> active : match start
  active --> finished : all questions answered
  active --> surrendered : surrender_match (confirmed)
  active --> forfeited : finalize while still active (host end / hard cap)
  finished --> [*] : terminal
  surrendered --> [*] : terminal
  forfeited --> [*] : terminal
  note right of active : disconnect is a room-member overlay (120s grace);<br/>not a match status
```

## Scope

1. **Migration** (new timestamped file, additive): allow `surrendered` on
   `multiplayer_match_players.status` (verify live CHECK first); optional
   `surrendered_at timestamptz`; new RPC `surrender_mp_match` security-definer,
   service-role-only, mirroring answer-RPC invariants. Do NOT apply to prod.
2. **`rooms-api`**: add `surrender_match` action + handler; register in
   `ACTIONS`; call RPC; on success broadcast sanitized standings/status and
   finalize if no `active` remain (reuse `finalizeMatch`).
3. **`finalizeMatch`**: rank only `finished` players (score desc →
   finished_at asc → name); `surrendered`/`forfeited` keep `rank=null`,
   `status` preserved; exclude DNF from win/podium wherever stats derive.
   Audit `my_stats`/`my_matches`/`room_history` SQL/functions for rank usage.
4. **`mpApi.ts`**: types (`"surrendered"` status), `surrenderMatch()` helper.
5. **Frontend (minimal for this phase)**: surrender button + confirm dialog in
   match view; disable answer controls after surrender; basic surrendered
   panel. Full UX polish is Phase 03.
6. **`finish_match` member path**: decide whether early member exit maps to
   surrender (recommended: keep action but treat as surrender semantics, or
   restrict it — resolve in implementation; do not leave "quit = finished").

## Race-condition requirements

- Surrender vs in-flight answer: whichever commits first wins; the loser gets
  a clear rejection (`not_active`/`match_over`). Implement via conditional
  `UPDATE ... WHERE status='active'` inside the RPC (same row lock the answer
  RPCs take).
- Duplicate surrender: idempotent success or `already_surrendered` — no double
  transitions.
- Surrender vs finalize: if match already `completed` → `match_over`.
- Consistent lock ordering with answer RPCs (match row → member row →
  match_player row) to avoid deadlocks.

## Files/modules affected

- `supabase/migrations/<new>_mp_surrender.sql` (new)
- `supabase/functions/rooms-api/index.ts` (action, handler, finalizeMatch, standings shape)
- `src/game/mpApi.ts`
- `src/components/multiplayer/MultiplayerScreen.tsx` (+ possibly new small components)
- `src/components/multiplayer/MpMatchResults.tsx` (status labels)
- tests: `tests/multiplayer.spec.ts` additions; possible new unit tests

## Data/API changes

- New status value `surrendered`; possible `surrendered_at`.
- New action `surrender_match`; standings payload already carries `status`.
- `finalizeMatch` rank semantics change (finishers only).

## Security implications

- Surrender is self-scoped (caller = match player); cannot affect others.
- No new client write paths; RPC service-role-only.
- Broadcasts stay sanitized.

## Edge cases

Listed in Phase 01 + Phase 07 matrix (17 scenarios).

## Testing requirements

- Unit: status label/eligibility helpers if extracted.
- SQL/RPC: idempotency, race vs answer, finalize-once (document evidence).
- E2E: surrender flow both modes; all-DNF; one-finisher; host surrender;
  rematch after surrender.

## Acceptance criteria

- [ ] `surrender_match` live, authenticated, membership-checked, idempotent.
- [ ] Surrendered players reject further answers (RPC + legacy path).
- [ ] Finalize ranks finishers only; DNF preserved with reason.
- [ ] No-winner and single-finisher cases correct.
- [ ] `npm run verify` green; e2e surrender scenarios pass.
- [ ] Phase doc updated with actual implementation + test results.

## Dependencies

Phase 00 live-schema check (Q1) and Phase 01 decisions.

## Known risks

- Live CHECK constraint may require constraint migration (inspect first).
- `my_stats` wins/podiums SQL may count ranks — must verify before changing
  finalize or stats will lie.
- Legacy submit fallback path must also reject surrendered players.

## Implementation notes (2026-12-16)

Implemented:

- `supabase/migrations/20261216130000_mp_surrender.sql` — extends
  `multiplayer_match_players_status_check` with `'surrendered'`, adds
  `surrendered_at`, creates `surrender_mp_match` RPC (security definer,
  service-role-only; conditional `UPDATE ... WHERE status='active'` for
  race-safe idempotent transition; returns player + pending_active +
  standings). **Not applied to production.**
- `rooms-api/index.ts` — `surrender_match` action + `handleSurrenderMatch`
  (RPC fast path, `unavailable` 503 when function missing, finalize-on-zero-
  active, sanitized standings broadcast). `finalizeMatch` now ranks finishers
  only (`status='finished'`); DNF rows get `rank=null`; `game_sessions` rows
  keep `rank:null` for DNF. `handleFinishMatch` member early-exit now records
  `surrendered` (was `finished` — the v1 defect) and no longer marks the room
  member `finished`.
- `src/game/mpApi.ts` — `surrenderMatch()` helper.
- `MultiplayerScreen.tsx` — two-step inline surrender confirm, surrendered
  read-only panel (score/progress preserved, Leave room), answer() guard for
  non-active match status, `myPlayer` reset on match start/rematch,
  human status labels in live standings.
- `MpMatchResults.tsx` — DNF label instead of fake `#n` rank for null ranks.
- `globals.css` — `.mp-status`, `.mp-surrender*`, `.mp-dnf` styles.

Verified: `npm run verify` green (lint 0 errors, typecheck, 212 unit tests);
esbuild syntax check on rooms-api passes. Answer RPCs already reject
`surrendered` via `status <> 'active'` guard; legacy TS submit path has the
same guard. `my_stats` needs no change — null ranks exclude DNF from
wins/podiums/avgRank automatically.

## Review gate results (2026-12-16)

Critical invariants audited against the full diff; all PASS after two fixes:

1. **Surrender vs. early exit — PASS.** `surrender_match` is reachable only
   from the explicit two-step confirm UI; `finish_match` is called by the
   client only as host `force:true`. The member early-exit branch of
   `handleFinishMatch` is defensive-only (no client path reaches it) and now
   records `surrendered`, never `finished`. `leave_room` touches only room
   membership — disconnects, refreshes, unmounts and network drops cannot
   surrender a player (surrender requires an explicit action by an active,
   in-grace member).
2. **Answer/surrender race — PASS after fix.** `submit_mp_answer` and
   `submit_mp_typed_answer` are CREATE OR REPLACEd in the migration with
   `FOR UPDATE` added to the match-player read (bodies otherwise verified
   byte-identical). All terminal transitions on the match_player row
   (answer commit, surrender, finish, finalize pass-1 forfeit) now serialize
   on that row lock; the loser re-reads committed status and is rejected by
   its own `status <> 'active'` guard. No lost answer, no duplicate scoring,
   no post-surrender answer. Answer-then-surrender commits both in order —
   the answer legitimately preceded the surrender.
3. **Finalization/rankings — PASS.** `finalizeMatch` pass-1 forfeits only
   `status='active'` rows (set-based conditional update); pass-2 ranks
   `status='finished'` only. Surrendered/forfeited get `rank=null`;
   all-surrendered matches produce no winner; a single finisher gets rank 1.
   `game_sessions` history rows are kept for DNF with `rank:null`;
   `my_stats` derives wins/podiums from non-null ranks — no change needed.
4. **Room/rematch — PASS.** Surrender updates only
   `multiplayer_match_players` (+ `last_seen_at` refresh on the member row).
   Room membership, roles and host ownership are untouched; rematch still
   requires `room.status='completed'` which only `finalizeMatch` sets.
5. **Regression — PASS.** Speedrun Quiz / Type Romaji are single-player and
   untouched; normal match completion path unchanged (submit RPC bodies
   identical except the row lock); `npm run verify` green after review fixes
   (0 lint errors, typecheck, 212 unit tests); esbuild syntax check passes.

Fixes applied during the gate:

- Added `FOR UPDATE` to both answer RPCs inside the migration (closes the
  read-then-surrender window described above).
- Moved the already-surrendered idempotent return in `surrender_mp_match`
  BEFORE the disconnect-grace check, so a retry after a dropped connection
  confirms the committed surrender instead of erroring `disconnected`.

## Test results

- Unit/typecheck/lint: PASS (212 tests).
- RPC/concurrency/e2e: PENDING — requires migration application (not
authorized in this milestone) + Edge Function redeploy.

## Remaining issues

- Migration `20261216130000` must be applied before `surrender_match` works;
  rooms-api must be redeployed with the new action.
- Surrendered room members still show "in match" in memberStatusLabel contexts
  outside the match view (cosmetic; Phase 03/05).
- E2E surrender scenarios (Phase 07 matrix) blocked on deploy.
