# DATA_MODEL_AND_SECURITY — Multiplayer v2

## Verified tables (project `wreywwcwmdqnyisnqnos`)

| Table | Role | Client access |
|---|---|---|
| `multiplayer_rooms` | room row: code, name, status, settings jsonb, host_user_id, seed, starts_at, expires_at | none direct (service role / rooms-api only) |
| `multiplayer_room_players` | membership: room_id, user_id (anon ok), display_name, role, status, is_ready, last_seen_at | none direct |
| `multiplayer_matches` | match row: room_id, match_index, status, seed, question_count, settings_snapshot, questions (sanitized), answer_key (private), started_at, ended_at | none direct |
| `multiplayer_match_players` | per-player match row: score, correct_count, answered_count, duration_ms, rank, status, finished_at | none direct |
| `multiplayer_match_answers` | per-answer: option_index, answer_text (≤100 chars), is_correct, response_ms, points; unique `(match_id, match_player_id, question_index)` | none direct |
| `rate_limits` | fixed-window counters for join/create/etc. | service role |

Earlier migrations are not in the repo; only
`20261216120000_mp_typed_answers.sql` and `20261216120001_mp_answer_rpc_hardening.sql`
are committed. **Any v2 migration must be a new timestamped file, additive,
and must first verify live CHECK constraints on
`multiplayer_match_players.status` / `multiplayer_matches.status` /
`multiplayer_room_players.status`** (inspect via Supabase MCP; restore project
from pause if needed — read-only inspection only, no changes without
authorization).

## Status model (verified in code)

- Room: `waiting → starting → in_progress → completed`; side states
  `cancelled`, `expired`.
- Room player: `joined | ready | active | finished | left | forfeited`;
  `disconnected` exists in the live CHECK and is also derived from
  `last_seen_at` age (>120 s) via `effectiveStatus()`/`activeMembers()`.
- Match player: `active → finished | forfeited` (forfeited stamped at
  `finalizeMatch`). **v2 adds `surrendered`** — live CHECK
  `multiplayer_match_players_status_check` currently allows only
  `('active','finished','forfeited')` (verified 2026-12-16).
- Match: `in_progress → completed` (+ cancelled/expired via room sweep).

## Planned v2 schema change (Phase 02)

Minimal additive migration, e.g. `YYYYMMDDHHMMSS_mp_surrender.sql`:

1. Extend `multiplayer_match_players_status_check` to include `'surrendered'`
   (drop + re-add CHECK with the full list — verified live definition:
   `status = ANY (ARRAY['active','finished','forfeited'])`).
2. Optional `surrendered_at timestamptz` on `multiplayer_match_players`.
3. New RPC `surrender_mp_match(p_match_id, p_user_id)` `security definer`,
   `service_role`-only EXECUTE, mirroring `submit_mp_answer` invariants:
   membership check, match `in_progress`, `mp.status='active'` guard,
   conditional `UPDATE ... WHERE status='active'` for idempotency/race safety,
   returns updated player + pending-active count + standings readback.
4. Indexes: none new expected (lookups already by match_id/user_id).

Backward compatibility: old rows keep `active/finished/forfeited`; UI must
treat unknown statuses defensively.

## Security invariants to preserve

- Service-role-only writes; RPCs `revoke all` from public/anon/authenticated,
  `grant execute` to `service_role` only.
- Surrender must be caller-scoped: `p_user_id` comes from the verified caller
  inside `rooms-api` (`authenticate`), never trusted from body beyond matchId.
- No answer-key or private data in broadcasts; `surrendered` status labels are
  safe to broadcast (already-visible participation info).
- Rate limiting: reuse `rate_limits` pattern for surrender if abuse surface
  warrants (likely unnecessary — it's self-scoped and terminal).
- `game_sessions`/`session_item_feedback`/`user_progress` paths unchanged;
  surrendered players' partial answers remain valid learning history.
