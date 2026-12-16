# Multiplayer — Data Model & Security

- **Date:** 2026-12-15
- **Status:** SPECIFICATION — documentation only; **no tables created, no migrations applied**
- **Depends on:** `MULTIPLAYER_TECHNICAL_ARCHITECTURE.md`, `PRODUCT_DISCOVERY_AND_CURRENT_STATE.md`
- **Verified baseline schema:** `drizzle/schema.ts` + prod `pg_policies` (see discovery doc §7)

---

## 1. Existing schema (Verified — do not break)

| Table | Owner | Notes |
|---|---|---|
| `game_sessions` | user | Unique `(user_id, client_session_id)`; CHECK constraints on mode/status (exact enum — **verify migration 0001 before adding a multiplayer mode value**) |
| `session_item_feedback` | user | Composite FK → `(session_id, user_id)` |
| `user_progress` | user | `revision` optimistic concurrency |
| `admin_users` / `admin_audit_logs` | service-role | Admin boundary — untouched |
| `todos` | public read | `/supabase-demo` — untouched |

## 2. Proposed new tables (design only)

```mermaid
erDiagram
    multiplayer_rooms ||--o{ multiplayer_room_players : has
    multiplayer_rooms ||--o{ multiplayer_matches : hosts
    multiplayer_matches ||--o{ multiplayer_match_players : scores
    multiplayer_room_players ||--o{ multiplayer_match_players : plays
    auth_users ||--o{ multiplayer_room_players : "may be (nullable)"
    auth_users ||--o{ multiplayer_match_players : "may be (nullable)"
```

### `multiplayer_rooms`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | internal identity; channel topic uses this |
| `code` | text unique | human join code, 8 chars unambiguous alphabet (no 0/O/1/I), generated server-side with retry |
| `name` | text | ≤40 chars, plain text |
| `passcode_hash` | text null | hash only — **never plaintext** (see §4) |
| `host_player_id` | uuid → room_players | denormalized for fast lookup; kept in sync on host transfer |
| `status` | text | `waiting/starting/in_progress/completed/cancelled/expired` + CHECK |
| `settings` | jsonb | `{mode, deckId, questionCount, maxPlayers, timerMs}` — validated server-side against allowlist |
| `match_seed` | text null | set at start; deterministic question ordering |
| `starts_at` | timestamptz null | server clock authority |
| `created_by_user_id` | uuid null → auth.users | null for guest hosts |
| `created_at` / `updated_at` / `expires_at` | timestamptz | idle expiry |

### `multiplayer_room_players`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | = player token basis |
| `room_id` | uuid → rooms | FK cascade |
| `user_id` | uuid null → auth.users | null = guest |
| `display_name` | text | ≤20 chars, sanitized plain text |
| `player_token` | uuid | secret join/reconnect credential — stored hashed or as high-entropy uuid; **treated as a bearer secret** |
| `role` | text | `host`/`member` |
| `status` | text | joined/ready/active/finished/disconnected/reconnecting/left/forfeited |
| `joined_at` / `last_seen_at` | timestamptz | presence assist + grace calc |
| unique | `(room_id, user_id)` where user_id not null; `(room_id, player_token)` | double-join protection |

### `multiplayer_matches`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK | |
| `room_id` | uuid → rooms | |
| `match_index` | int | rematch support later |
| `seed` | text | copied from room at start |
| `status` | text | lobby→completed/cancelled |
| `started_at` / `ended_at` | timestamptz | server time |
| `settings_snapshot` | jsonb | frozen config |

### `multiplayer_match_players`

| Column | Type | Notes |
|---|---|---|
| `match_id` / `room_player_id` | uuid FKs | composite uniqueness `(match_id, room_player_id)` |
| `user_id` | uuid null | for authed result sync |
| `display_name` | text | snapshot (names may change) |
| `score` / `correct_count` / `answered_count` / `duration_ms` | int | validated server-side |
| `answers` | jsonb null | compact per-question results — **Decision required** (v1 may store aggregates only) |
| `rank` | int | computed at completion |
| `status` | text | finished/forfeited/disconnected |

## 3. RLS policy sketch (Recommended — finalize at implementation)

Principle: **clients never write room/match state directly.** All mutations via `rooms-api` (service role). RLS grants reads only where safe:

| Table | authenticated/anon SELECT | writes |
|---|---|---|
| `multiplayer_rooms` | members of the room only (via `room_players` membership check) — exposes `code`? **No**: code needed to join; select policy limited to non-sensitive columns or via function | service-role only |
| `multiplayer_room_players` | co-members only (same room); never expose `player_token` to others | service-role only |
| `multiplayer_matches` / `match_players` | members of room; results visible to participants | service-role only |
| `game_sessions` (new mp rows) | existing owner policies unchanged — mp sessions are normal owner rows for authed users | owner insert via sync path or service-role at `submit_result` |

Guest reads: guests have no `auth.uid()` — PostgREST RLS can't identify them. **Recommended:** all guest room reads go through `rooms-api` (service role, token-validated) or private Realtime channel only; **do not** grant anon SELECT on room tables. Guests' Postgres footprint stays zero — consistent with "guest = localStorage only" model.

Realtime authorization: private channel `room:<id>` requires `realtime.messages` RLS policies (per Context7-verified docs) checking membership — likely implemented as a `security definer` function `is_room_member(room_uuid)` consulted by channel topic patterns, or channel topics carrying a capability token. **Decision required / spike needed** — this is the least-documented part; prototype before committing.

## 4. Security requirements

| Requirement | Design |
|---|---|
| No plaintext passcodes | Store `passcode_hash` only. **Recommended:** `crypt()` (pgcrypto) or SHA-256+salt computed inside `rooms-api`; passcode never returned by any API after creation |
| No passcodes in URLs | Invite link carries room `code` only (Verified requirement) |
| No public room enumeration | `join_room` requires the code (128-bit-ish space); rate-limit join attempts per IP/token; no "list rooms" action exists |
| No unrestricted room writes | All writes service-role via function; client SDK has no INSERT/UPDATE grants |
| No player modifying others' scores | Scores written only by `submit_result` after validation; `match_players` has no client write path |
| No unauthorized host controls | `start_match`/`end_match`/`set_ready(host)` check `role='host'` server-side; host transfer only via function |
| RLS on all persistent tables | Enabled on every new table; service-role bypass documented |
| Server-side validation | Settings allowlists (mode/deck/count), name length, score bounds, timing sanity |
| Rate limiting | Join attempts, passcode failures (~5 → cooldown), room creation per IP/day — implement in function (simple counters table or Upstash-style; free-tier friendly: DB-backed fixed window) |
| Safe guest identity | `player_token` = 128-bit random, stored hashed or treated as bearer secret, never exposed to other members beyond display needs; sessionStorage-scoped client-side |
| No private data exposure | Channel payloads carry display names + game events only; emails/user ids never broadcast |
| Admin security preserved | `admin_users`/`admin_audit_logs`/`admin-api` untouched; mp tables get no admin bypass beyond existing service-role pattern; admin can later add mp stats via existing aggregate functions |
| user_progress isolation | Multiplayer must not write `user_progress` directly except through existing `runSync` revision path; mp sessions appear in history like solo ones |

## 5. Solo vs multiplayer history — Recommended

- Authed players' mp results → `game_sessions` rows with `game_mode = "multiplayer"` (or `speedrun` + `variant: "multiplayer"` — **Decision required**; recommend `variant` approach IF the `game_mode` CHECK constraint makes adding values costly — verify 0001).
- `session_item_feedback` for mp: per-answer feedback rows optional v1.1.
- Solo stats integrity: `computeStats`/`bests`/mastery denominators are keyed by `deckId:mode[:challenge]` — mp rows use a distinct key namespace so solo `bests`/`stats` never mix. **Verify** `history.ts` grouping handles unknown modes gracefully (it should — modes are strings).
- Admin views: `admin-api` `GAME_MODES` allowlist must add the mp mode or sessions become unfilterable-but-visible; `user_sessions` filter enum update needed (Verified gap).
- Progress screen: mp sessions appear in personal History like any session; optional "Multiplayer" badge via `variant`.

## 6. Room code & token generation — Recommended

- Room code: 8 chars from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no vowels-confusable, no 0/O/1/I/L) → ~40 bits; unique index + retry on collision.
- Player token: `crypto.randomUUID()` per join; stored server-side; client keeps in sessionStorage for reconnect.
- Match seed: server-generated UUID/hex → clients feed into deterministic question ordering.

## 7. Deferred schema items

- Chat/messages table — Deferred (no chat in MVP).
- Spectator mode — Deferred.
- Room persistence beyond match — rooms are ephemeral by design; completed rooms retained only for results audit (retention **Decision required**, recommended 30 days then purge via scheduled job).
- Team/coop entities — Deferred.

## 8. v1.1 schema additions (migrations 0008/0009 — NOT yet applied)

| Change | Detail |
|---|---|
| `multiplayer_match_answers.answer_text` | `text null`, CHECK `char_length ≤ 100` — sanitized typed romaji submission; NULL for MC answers. Backward compatible: old rows unaffected, MC path unchanged. |
| `submit_mp_typed_answer` RPC | `security definer`, service-role EXECUTE only; mirrors `submit_mp_answer` invariants (membership, match window, sequential `answered_count`, 120 s disconnect grace, timing bounds, 250 ms scoring floor, `speedrunPoints`, standings readback, unique-violation → `duplicate`). Validates `p_answer_text` (≤200 chars) against answer-key `accepted` after normalize-parity transform; rejects non-`t:"type"` entries. |
| `submit_mp_answer` hardening (0009) | `CREATE OR REPLACE` adds an explicit `t:"type"` rejection — closes the bypass where a null `option_index` on a typed question recorded a wrong MC answer and advanced the question. All other invariants byte-identical to 0007. |
| Grants | Both functions: `revoke all` from public/anon/authenticated, `grant execute` to `service_role` only. |

No new tables, no RLS changes, no client grants — typed answers inherit the existing service-role-only boundary. `answer_text` is only ever returned for the caller's own `match_player_id` rows (review/mistakes), preserving `isSelf` scoping.
