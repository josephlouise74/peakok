# Multiplayer — Room & Match Lifecycle

- **Date:** 2026-12-15
- **Status:** SPECIFICATION — documentation only, no implementation authorized
- **Depends on:** `MULTIPLAYER_PRODUCT_BRAINSTORM.md`, `MULTIPLAYER_TECHNICAL_ARCHITECTURE.md`, `MULTIPLAYER_DATA_MODEL_AND_SECURITY.md`

---

## 1. Room lifecycle — state machine

Proposed states (final set — each maps to a `multiplayer_rooms.status` value):

```mermaid
stateDiagram-v2
    [*] --> waiting : create_room (via rooms-api)
    waiting --> starting : host starts match
    starting --> in_progress : countdown complete / first question broadcast
    in_progress --> completed : all players finished or host ends
    waiting --> cancelled : host cancels / last member leaves
    starting --> cancelled : host cancels
    in_progress --> cancelled : host force-ends
    waiting --> expired : idle timeout
    starting --> expired : idle timeout
    in_progress --> expired : hard timeout (safety)
    completed --> [*] : results viewed, room archived
    cancelled --> [*]
    expired --> [*]
```

| State | Meaning | Who can act |
|---|---|---|
| `waiting` | Lobby open, players joining/leaving, ready flags optional | host: start/cancel; members: join/leave/ready |
| `starting` | Brief countdown (3-2-1) before first question | system/host only |
| `in_progress` | Questions being answered | members: answer; host: end match |
| `completed` | Results finalized and persisted | read-only; members return to lobby |
| `cancelled` | Host or system aborted before completion | read-only |
| `expired` | Idle/hard timeout cleanup | read-only |

**State transition authority (Recommended):** all transitions are written by the **rooms Edge Function** (`rooms-api`) or by the host client *via* that function — never by direct client table writes. Broadcast messages may *announce* transitions, but durable state changes go through the function so they are validated, audited, and RLS-safe. This mirrors the `admin-api` precedent (Verified pattern in this codebase).

## 2. Player lifecycle — states

| State | Entry | Exit |
|---|---|---|
| `joined` | Insert into `multiplayer_room_players` after code+passcode validation | leave/kick/room end |
| `ready` | Member toggles ready in lobby (optional for MVP — **Decision required**) | unready, start |
| `not_ready` | Default on join | ready toggle |
| `active` | Match in progress and player has unanswered questions | finish/disconnect |
| `finished` | Player completed all questions or hit end condition | results |
| `disconnected` | Presence timeout / socket drop | reconnect or forfeit |
| `reconnecting` | Rejoin with valid player token within grace window | active or left |
| `left` | Explicit leave or grace expired | — |
| `forfeited` | Disconnected past grace period during `in_progress` | — (score frozen) |

**Elimination:** not used in the recommended speedrun MVP (everyone finishes independently). If survival-style modes are added later, `eliminated` becomes relevant.

## 3. Required user flows

### 3.1 Create room
1. Player selects Multiplayer → Create Room.
2. Form: room name (required), passcode (optional), max players, mode/deck/count.
3. Client calls `rooms-api { action: "create" }` → server generates room code + stores hashed passcode → returns `{ roomId, code }`.
4. Client builds invite link `${getSiteUrl()}?room=${code}` → copy/share UI.
5. Creator auto-joins as `host`, lands in `waiting` lobby.

### 3.2 Share invitation
- Copy link button + "Share" (Web Share API where available — graceful fallback to copy).
- Link contains **code only, never passcode** (Verified requirement).

### 3.3 Join room (link or manual)
1. App loads `/` → detects `?room=CODE` → shows join prompt (or auto-prompts for display name/passcode).
2. Manual path: Multiplayer → Join Room → enter code.
3. Client calls `rooms-api { action: "join", code, passcode?, displayName }`.
4. Server validates: code exists, status allows joins (`waiting` only — **Recommended**: no mid-match joins in MVP), not full, passcode hash matches, rate limits OK.
5. On success: player row created, Realtime channel joined, lobby shown.

### 3.4 Passcode validation
- Passcode compared server-side against stored hash (see data-model doc). Failed attempts counted per room+IP; **Recommended** lockout after ~5 failures (Decision required on exact number).
- UI: generic "incorrect passcode" error — no hints about whether code vs passcode failed beyond what is needed.

### 3.5 Waiting lobby
- Member list (display name, ready state, host badge), room settings summary, invite link re-share.
- Host sees "Start match" (enabled when ≥2 players — **Recommended** minimum; Decision required whether solo-practice room allowed).

### 3.6 Host starts → countdown
- Host triggers `rooms-api { action: "start" }` → status `starting`, server picks **match seed** (deterministic question order for all clients).
- 3-2-1 countdown broadcast; at zero, status `in_progress`, first question broadcast.

### 3.7 Multiplayer gameplay (recommended speedrun race)
- Server/host broadcasts question sequence metadata (seed, count, deck, mode). Each client deterministically rebuilds the same `questions` array using the existing pure builders (`buildQuestions`) with the seed.
- Each player answers independently; answers are broadcast as `{playerToken, questionIndex, chosenIndex, responseMs}` events.
- Scores computed deterministically per client from shared question data + own answers; **score updates are also gossiped** so late-join viewers/lobby see live standings.
- Question advance is per-player (own pace) — no global "next question" barrier in MVP. **Alternative:** synchronized rounds (everyone answers Q1 together) — more complex, Deferred for MVP unless Decision required resolves otherwise.

### 3.8 Disconnect / reconnect
- Presence heartbeat loss → member marked `disconnected` for all to see.
- Reconnect: client rejoins channel with stored player token → server validates token + room status → state resync (current question index, own score, standings) → `reconnecting` → `active`.
- Grace period: **Decision required**; recommended 60–120 s. Past grace during `in_progress` → `forfeited`, score frozen, match continues.

### 3.9 Host disconnects
- **Recommended:** promote earliest-joined active member to host (transfer recorded server-side). If no members remain → room `cancelled`/`expired`.
- Alternative: match auto-cancels on host loss — simpler but frustrating; rejected for MVP unless implementation cost forces it (Decision required at architecture review).

### 3.10 Match ends
- End condition (recommended): all active players finished OR host ends OR hard timeout.
- Each client submits final result via `rooms-api { action: "submit_result" }` → server validates (score bounds vs question count, timing sanity) → writes `game_sessions` rows for signed-in players → status `completed`.
- Results broadcast → results screen (ranked standings, per-player score/accuracy).

### 3.11 Return to lobby / leave / expire
- "Return to lobby" → player area lobby (room stays `completed`, joinable? — **Recommended**: completed rooms are read-only; host may start a rematch → new match in same room, **v1.1**).
- Leave room at any point → member row `left`; last member leaving `waiting` room → `cancelled`.
- Idle `waiting` room → `expired` after timeout; `in_progress` hard cap prevents stuck rooms.

## 4. Race conditions & edge cases — Required handling

| Case | Rule |
|---|---|
| Double join (same user/code twice) | `rooms-api join` is idempotent per (room, identity): signed-in → one row per `user_id`; guest → one row per player token. Re-join returns existing membership. |
| Duplicate answers | Per-player per-question `seq`/index — first accepted answer wins; duplicates ignored client-side and rejected server-side if submitted twice. |
| Answer after finish/disconnect | Rejected; late answers don't count (server validates against match window). |
| Abandoned rooms | `waiting` idle → `expired`; `in_progress` with all-but-one gone → host ends or hard timeout → `completed`/`cancelled`. |
| Host departure mid-lobby | Promote next member (see 3.9). |
| Room code collisions | Server generates codes with uniqueness check + retry; codes are room-scoped, not user-chosen. |
| Clock skew | All deadlines computed from **server timestamps** broadcast in match-start message (`startsAt`, `questionMs`); clients display countdowns but never authoritatively judge expiry — **Recommended** (see technical architecture doc). |
| Rejoin after `completed` | Read-only spectate of results or fresh join rejected — **Recommended**: rejected with "match already completed". |

## 5. Persistence vs ephemeral split — Recommended

| Data | Store | Why |
|---|---|---|
| Room row, membership, status, settings, passcode hash | Postgres (`multiplayer_rooms`, `multiplayer_room_players`) | Durable, RLS-able, queryable by Edge Function |
| Match metadata + final results | Postgres (`multiplayer_matches`, `multiplayer_match_players`) | History/audit, admin visibility |
| Live presence, lobby chatter state, answer events, score ticks | Realtime Broadcast + Presence (ephemeral) | Low latency, no DB write per answer |
| Per-answer detail for history | `session_item_feedback`-style rows OR embedded in match result payload | Decision required — recommend aggregate result first, per-answer detail v1.1 |

**Principle (Recommended):** Postgres holds *truth* (rooms, membership, final results); Realtime carries *events* (presence, answers, standings). Clients never write match state directly to Postgres.

---

## 6. v1.1 implementation notes (2026-12-16 — as built)

The spec above was written pre-implementation; the shipped lifecycle matches it with these deltas:

- **Settings are richer than the spec sketch:** `settings` = `{mode, deckId, content?, questionCount, maxPlayers, requireReady}`. `mode` ∈ `speedrun | typeRomaji`; `content` = `{kanaTypes?, kanaRows?, kanjiIds?}` (kana categories incl. yōon, optional gojuon rows, custom N5 kanji). Validated identically on `create_room` and host-only `update_settings` (pre-start only) via `validateRoomSettings`; invalid/empty selections rejected server-side.
- **Question generation moved server-side:** `start_match` builds questions via the bundled engine (`mp-engine.js`) from a secret `engineSeed`; `answer_key` + sanitized `questions` are snapshotted into `multiplayer_matches` — immutable per match, used by review/history/practice. The spec's "clients rebuild from shared seed" model was superseded for security (see `MULTIPLAYER_UX_AND_SECURITY_AUDIT.md` §5).
- **Type Romaji answers:** typed submissions go through `submit_mp_typed_answer` (romaji validated against server-side accepted list, stored in `answer_text`); the MC RPC rejects typed-key questions (migration `0009`).
- **Rematch:** host "rematch" creates a new match row in the same room; previous matches/snapshots untouched.
- **Practice loop:** completed-match review + `my_mistakes` feed the solo `mpPractice` engine (typed questions included via `freeTextAccepted`) — practice never mutates match records.
