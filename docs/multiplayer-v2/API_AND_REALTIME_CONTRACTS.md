# API_AND_REALTIME_CONTRACTS — Multiplayer v2

## rooms-api actions (current, verified)

All POST JSON to `rooms-api` via `mpApi(client, {action, ...})`. Identity =
caller JWT (anon or authed). Errors: `{error: code, message}` + HTTP status.

| Action | Purpose | Key checks |
|---|---|---|
| `create_room` | new room + host membership | settings validation, rate limit |
| `preview_room` | join-preview by code (no auth membership) | swept room state |
| `join_room` | join by code (+passcode) | waiting only, capacity, rate limit |
| `room_state` | authoritative resync | membership; refreshes last_seen_at |
| `leave_room` | exit room | idempotent |
| `set_ready` | ready toggle | lobby states |
| `heartbeat` | presence assist | membership |
| `update_settings` | host edits settings | host-only, pre-start |
| `start_match` | begin match: build questions+answer_key server-side | host, ≥2 players, ready gate |
| `submit_answer` | MC or typed answer | RPC path + legacy fallback |
| `finish_match` | member early-finish OR host force end | see gap below |
| `end_match` | alias of finish_match (host force) | |
| `match_state` | match snapshot/poll | membership |
| `rematch` | completed room → waiting | ≥2 eligible members |
| `my_matches` / `room_history` / `match_detail` | history reads | caller-scoped |
| `my_stats` / `my_mistakes` | aggregates + learning items | caller-scoped |

## v2 addition (planned, Phase 02)

`{ action: "surrender_match", matchId }` →

- 200 `{ ok:true, player, finished:false, standings, surrendered:true, canFinalize? }`
- Errors reusing existing codes where possible: `invalid_match`, `not_found`,
  `match_over` (409), `not_a_member` (403), `not_in_match` (403),
  `not_active`/`already_surrendered` (409, idempotent-friendly), `disconnected`
  only if policy decides surrendered-via-disconnect is not allowed (it isn't —
  surrender is explicit; a disconnected player simply can't call it until
  reconnected, matching answer rules).
- Idempotent: repeat call returns current surrendered state, not an error
  storm (decide exact semantics in Phase 02; prefer 200 with `already:true`).

## Realtime events (verified)

Private channel topic = `room_id`. Server→clients (post-commit, caller JWT):

| Event | Payload (sanitized) | When |
|---|---|---|
| `standings` | `{standings[], matchId, t}` | every accepted answer |
| `match_start` | match metadata + sanitized questions | start_match |
| `match_end` | `{standings[], match:{id,status,endedAt}, t}` | finalizeMatch |

Client→channel: `lobby` updates; idempotent `match_start`/`match_end` fallback.

v2 needs: per-player `status` in standings payload (check
`publicStandings` — currently selects status already, so likely free) and/or a
`surrendered` broadcast. Prefer extending `standings` rather than a new event.

## Polling fallback

`room_state` every ~10 s during lobby/match; `match_state` for match detail.
All UI must reconcile from these authoritative reads — broadcasts are hints.
