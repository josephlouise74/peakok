# CURRENT_STATE — verified multiplayer reality (Phase 00 output)

- **Audit date:** 2026-12-16
- **Commit:** `10cb843` on `main` ("docs: record Configurable Multiplayer v1.1 production release")
- **Method:** source inspection of `supabase/functions/rooms-api/index.ts`,
  `src/game/mpApi.ts`, `src/components/multiplayer/*`, migrations, and existing
  `docs/MULTIPLAYER_*.md`. Live DB not re-inspected this session (project may be
  paused); schema claims below cite migrations + code.

## 1. Git / working tree

- Branch `main`, clean except untracked `.tmp-*.mjs` QA scripts (pre-existing, not ours — leave alone).
- No commits made for v2 yet.

## 2. Backend: `rooms-api` Edge Function

`supabase/functions/rooms-api/index.ts` (~2.7k lines) + bundled `mp-engine.js`
(esbuild bundle of `src/game/mpQuestions.ts`; **regenerate after any
`mpQuestions.ts` change**: `npx esbuild src/game/mpQuestions.ts --bundle
--format=esm --outfile=supabase/functions/rooms-api/mp-engine.js`).

Actions (`ACTIONS` set, dispatched ~line 2617):

`create_room, preview_room, join_room, room_state, leave_room, set_ready,
heartbeat, update_settings, start_match, submit_answer, finish_match,
match_state, rematch, my_matches, room_history, match_detail, my_stats,
my_mistakes, end_match` (alias → `handleFinishMatch`).

Constants: `MIN_PLAYERS=2`, `ROOM_IDLE_MS=2h`, `MATCH_HARD_CAP_MS=30min`,
`DISCONNECT_GRACE_MS=120s`, `MAX_RESPONSE_MS=120s`, `MIN_SCORE_MS=250`,
`ALLOWED_QUESTION_COUNTS={10,20}`.

### Answer submission (verified)

- `handleSubmitAnswer` → RPC `submit_mp_typed_answer` (when `answerText`
  present) or `submit_mp_answer` (otherwise); falls back to
  `handleSubmitAnswerLegacy` (TS path using `mp-engine` answer-key rebuild) when
  the RPC is missing or returns `error:"legacy"`.
- RPCs are `security definer`, `service_role`-only EXECUTE (migrations
  `20261216120000`/`20261216120001`). They enforce: membership, match
  `in_progress`, sequential `question_index = answered_count`, match window,
  timing bounds, 250 ms scoring floor, `speedrunPoints`, standings readback,
  unique-violation → `duplicate`.
- After RPC success: if `finished && pending_active===0` → `finalizeMatch`;
  then fire-and-forget `standings` broadcast via
  `POST /realtime/v1/api/broadcast` with the **caller's JWT** (service-role key
  is rejected by `realtime.messages` RLS on private channels).

### Match finalization (verified — `finalizeMatch`, ~line 608)

- Runs when: last active player finishes (RPC path / legacy path), all match
  players non-active after `finish_match`, host `force` end, or 30-min hard cap
  in `sweepRoom`.
- **Ranks every player**: sorts all `multiplayer_match_players` by score desc →
  `finished_at` asc → `display_name`; assigns `rank = i+1` to **all rows,
  including `active`→`forfeited` ones**. There is currently **no DNF
  distinction in ranking**.
- Non-`finished_at` rows get `duration_ms = null`.
- Writes `game_sessions` rows (`game_mode:"multiplayer"`, `variant:"multiplayer"`,
  `client_session_id = match_player.id`) for non-anonymous users when
  `status !== 'forfeited' || answered_count > 0` — i.e. **forfeited players with
  answers still get history rows**, and every ranked player gets `rank` in
  config/result.
- Sets match `completed`, room `completed`, broadcasts `match_end` (sanitized
  standings + endedAt) when a caller token exists.

### Player-facing early exit today (verified — `handleFinishMatch`, ~line 1863)

- Host + `force:true` → `finalizeMatch` for everyone (host end match).
- Any member with `mp.status === "active"` → sets **`status:"finished"`** +
  `finished_at`/`duration_ms`, mirrors room-player `finished`, and finalizes if
  nobody remains `active`.
- **Gap:** a member who quits early is recorded as `finished` and receives an
  official rank — there is no surrender/DNF path today. This is the core Phase
  02 defect to fix.

### Disconnect / forfeit (verified)

- `disconnected` is **derived**, not stored: `effectiveStatus()` and
  `activeMembers()` treat `joined/ready/active` members whose `last_seen_at`
  is older than 120 s as disconnected. `heartbeat`/`room_state`/answers refresh
  `last_seen_at`.
- RPCs reject answers with `error:'disconnected'` past grace (unless member
  status `finished`).
- `sweepRoom` (lazy, on any room-scoped call): expires `waiting/starting` rooms
  past `expires_at`; hard-caps `in_progress`; promotes earliest non-left/
  non-forfeited member to host when host is gone past grace (or cancels room if
  none and not in_progress).
- Where does `forfeited` get set on match players? `finalizeMatch` converts
  still-`active` rows → `forfeited`. Room players also use `forfeited` (join
  filter, rematch filter). Match-player `forfeited` currently only appears at
  finalization, not mid-match — verify in Phase 02 whether mid-match forfeit
  marking exists anywhere (grep shows none outside finalize).

### Rematch (verified — `handleRematch`, ~line 1917)

- Requires room `completed`; ≥ `MIN_PLAYERS` non-left/non-forfeited members.
- Resets room → `waiting`, clears `starts_at`, new `expires_at`; members'
  `status`→`joined`, `is_ready`→false (line ~1944). Old matches untouched.
- Host still gates `start_match`; `requireReady` enforced there.

## 3. Database objects (verified from migrations + code)

Repo contains only the two newest migrations
(`20261216120000_mp_typed_answers.sql`, `20261216120001_mp_answer_rpc_hardening.sql`);
earlier multiplayer migrations were applied outside the repo — **next migration
must pick a fresh timestamp and be additive**.

Tables: `multiplayer_rooms`, `multiplayer_room_players`,
`multiplayer_matches` (has `answer_key`, `questions`, `settings_snapshot`,
`seed`, `match_index`), `multiplayer_match_players` (`score`,
`correct_count`, `answered_count`, `duration_ms`, `rank`, `status`,
`finished_at`), `multiplayer_match_answers` (`option_index`, `answer_text`,
`is_correct`, `response_ms`, `points`; unique `(match_id, match_player_id,
question_index)`), `rate_limits`.

Status vocabularies in use:

| Table | Statuses observed |
|---|---|
| `multiplayer_rooms.status` | `waiting, starting, in_progress, completed, cancelled, expired` |
| `multiplayer_room_players.status` | `joined, ready, active, finished, disconnected*, left, forfeited` (*derived via `effectiveStatus`, may also be stored) |
| `multiplayer_match_players.status` | `active, finished, forfeited` — **no `surrendered` yet** |
| `multiplayer_matches.status` | `in_progress, completed` (+ cancelled/expired paths via room) |

`is_ready` is a separate boolean on room players (ready gate).

## 4. Frontend

- `src/components/multiplayer/MultiplayerScreen.tsx` (~1,861 lines) — single
  component, `View = "home" | "create" | "join" | "lobby" | "match" | "results"`.
  Hosts lobby, match play (MC + typed), results, reconnect/resume logic,
  10 s poll + Realtime `standings`/`match_start`/`match_end` handling.
- `MpMatchResults.tsx` (72 lines): `MpQuestionReview`, `MpStandingsList`.
- `MpHistoryScreen.tsx` (812): My Matches, Room Archives, Match Detail.
- `MpConfigFields.tsx`: settings editor (mode/deck/content/count/maxPlayers/requireReady).
- `MpStatsScreen.tsx`, `MpMistakesScreen.tsx`, `MpPracticeDoneScreen.tsx`.
- API client `src/game/mpApi.ts`; question builders `src/game/mpQuestions.ts`.

## 5. Realtime & security (verified)

- Private channel per room, topic = `room_id` (uuid); membership enforced by
  `realtime.messages` RLS via `is_room_channel_member()`.
- Server broadcasts post-commit only: `standings` (per answer), `match_start`,
  `match_end`; payloads sanitized; client applies monotonically via `t`.
- Client-originated broadcasts remain only for `lobby` and idempotent
  `match_start`/`match_end` fallback. Clients never broadcast `standings`.
- Answer keys never leave the server; sanitized `questions` (no answers) are
  snapshotted on the match for review.
- Guests = Supabase anonymous auth; identity = `user_id` (anonymous) +
  membership row; all privileged ops via `rooms-api`.

## 6. Live schema verification (2026-12-16, Supabase MCP, read-only)

Project `wreywwcwmdqnyisnqnos` is `ACTIVE_HEALTHY` (PG 17.12). Verified CHECK
constraints:

| Constraint | Allowed values |
|---|---|
| `multiplayer_rooms_status_check` | `waiting, starting, in_progress, completed, cancelled, expired` |
| `multiplayer_room_players_status_check` | `joined, ready, active, finished, disconnected, forfeited, left` — **`disconnected` IS a storable value**, not only derived |
| `multiplayer_matches_status_check` | `in_progress, completed, cancelled` |
| `multiplayer_match_players_status_check` | `active, finished, forfeited` — **`surrendered` requires a migration** |
| `multiplayer_match_answers` | unique `(match_id, match_player_id, question_index)`; `answer_text ≤ 100` |

Functions in `public`: `submit_mp_answer`, `submit_mp_typed_answer`,
`is_room_channel_member`, `admin_*`. **No `my_stats` SQL function** — stats are
computed in `rooms-api` `handleMyStats` (~line 2287) from stored
`rank`/`status`/`score`/`correct_count`/`answered_count`. Wins = `rank===1`,
podiums = `rank<=3`, avgRank ignores null ranks, `matches` counts every
completed-match participation row. ⇒ Setting `rank=null` for DNF players
automatically excludes them from wins/podiums/avgRank while preserving
participation counts — exactly decision D4.

Answer RPCs guard `v_mp.status <> 'active'` → a `surrendered` status is
rejected automatically once the CHECK allows it. Both RPCs also reject when
the member is past disconnect grace unless room status `finished`.

`publicStandings()` already includes `status` in broadcast payloads — live
standings can label surrendered/finished without a payload change.

## 7. Match lifecycle (as built)

```mermaid
flowchart LR
  A[create_room] --> B[waiting lobby]
  B --> C[start_match: build questions+key, status in_progress]
  C --> D[active play: submit_answer RPCs]
  D -->|last active finishes / all non-active| E[finalizeMatch]
  D -->|host force end_match| E
  D -->|30min hard cap in sweepRoom| E
  E --> F[completed: ranks, game_sessions, match_end broadcast]
  F --> G[rematch → waiting]
```

## 8. Known gaps v2 must address (evidence-backed)

1. **No surrender**: early `finish_match` records `finished` + official rank.
2. **Ranking ignores outcome**: `finalizeMatch` ranks forfeited/never-finished
   players alongside finishers; no DNF section possible without change.
3. **No finished/waiting or surrendered spectator UI states** (single `match`
   view; finished players presumably sit on last question — verify in Phase 03).
4. ~~Match-player statuses lack `surrendered`; CHECK constraints~~ — RESOLVED:
   live CHECK is `('active','finished','forfeited')`; migration must extend it.
5. ~~`game_sessions`/stats definitions~~ — RESOLVED: stats derive from stored
   `rank`; `rank=null` for DNF cleanly excludes wins/podiums while keeping
   participation counts. `game_sessions` rows are still written for DNF players
   with answers (history preservation) — rank field in config/result must be
   nulled for DNF.
