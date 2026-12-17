# PHASE 00 — DISCOVERY AND CURRENT-STATE AUDIT

**Status:** VERIFIED LOCALLY (source audit + live-schema audit complete)

## Objective

Document verified current behavior before any code change. No gameplay changes
in this phase.

## Completed

- Git/working-tree safety: branch `main` @ `10cb843`; only pre-existing
  untracked `.tmp-*.mjs` QA scripts; nothing reset/stashed/committed.
- Backend audit: all 19 `rooms-api` actions, constants, submit path
  (RPC fast path + legacy fallback), `finalizeMatch` ranking, `sweepRoom`,
  `handleRematch`, disconnect-grace model — see `CURRENT_STATE.md`.
- Frontend audit: `MultiplayerScreen.tsx` view union and responsibilities;
  results/history/stats/mistakes components inventoried.
- Schema audit: committed migrations + code-derived status vocabularies;
  identified that only the two newest migrations are in-repo.
- Realtime/security audit: private per-room channels, post-commit server
  broadcasts with caller JWT, 10 s poll reconciliation, sanitized payloads.

## Key discoveries (evidence in CURRENT_STATE.md)

1. Early `finish_match` marks the player `finished` with an official rank —
   there is no surrender/DNF path; quitting currently *improves* recorded
   outcome vs. staying to the end.
2. `finalizeMatch` assigns `rank = i+1` to **every** match player including
   still-`active`→`forfeited` rows — no finisher-only ranking exists.
3. `forfeited` match status is only stamped at finalization; disconnect is a
   derived room-member condition (120 s grace), not a match status.
4. Rematch is member-triggered on `completed` rooms; readiness resets.
5. Live DB CHECK constraints on `*_status` columns are not visible in repo —
   must be inspected (Supabase MCP; project may be paused) before writing the
   Phase 02 migration.

## Remaining

- [x] Live schema constraints + stats path — DONE via Supabase MCP
      (2026-12-16): CHECKs verified; stats computed in `handleMyStats` from
      stored rank (see CURRENT_STATE.md §6).
- [ ] Trace `MultiplayerScreen` match-view internals (finished player UX today)
      — feeds Phase 03 spec.
- [x] `disconnected` storage — it IS a valid stored value in the room-player
      CHECK, though code primarily derives it from `last_seen_at` age.

## Acceptance criteria

- [x] No code changed; working tree preserved.
- [x] Lifecycle, statuses, ranking, and security model documented with file refs.
- [ ] Live-schema verification recorded (blocked on project pause if needed).
