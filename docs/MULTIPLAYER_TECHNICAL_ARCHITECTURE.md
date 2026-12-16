# Multiplayer — Technical Architecture

- **Date:** 2026-12-15
- **Status:** SPECIFICATION — documentation only, no implementation authorized
- **Depends on:** `PRODUCT_DISCOVERY_AND_CURRENT_STATE.md`, `MULTIPLAYER_PRODUCT_BRAINSTORM.md`
- **Research checked:** Supabase Realtime docs via Context7 (`/supabase/realtime`) on 2026-12-15; project docs in-repo.

---

## 1. Verified current architecture (constraints)

- Next.js 16 static export — no API routes, no SSR, no middleware (Verified, `next.config.ts` + AGENTS.md).
- Single-route reducer SPA; `Screen` union is the navigation system (Verified).
- Browser Supabase client only: `utils/supabase/client.ts` → `getSupabase()` singleton (`src/game/auth.ts`).
- Privileged backend precedent: `admin-api` Edge Function — per-request JWT verify + role check + service-role DB access + audit logging (Verified, `supabase/functions/admin-api/index.ts`).
- Realtime: **not used today** (Verified — no channel/presence/postgres_changes references). supabase-js 2.120 ships Realtime client support — no new dependency strictly required.
- Game engine pure/React-free in `src/game/` (Verified, `peakok-game-logic` skill).

## 2. Supabase Realtime options — compared (docs-checked)

| Feature              | What it does                                                                                                     | Fit for PEKOK rooms                                                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Broadcast**        | Ephemeral pub/sub messages on a channel; supports `ack`, optional self-echo, optional replay on private channels | **Recommended** for answers, score ticks, lobby events, countdowns                                                                                |
| **Presence**         | Shared ephemeral state (who's online, custom keys like ready/status)                                             | **Recommended** for lobby member list + disconnect detection                                                                                      |
| **Postgres Changes** | CDC stream of table writes                                                                                       | **Not recommended for live match events** — write-per-answer would be costly and leaky; useful only if we later want lobby state mirrored from DB |
| **Edge Functions**   | Server-side privileged logic                                                                                     | **Recommended** for room create/join/passcode/start/result-submission (same pattern as `admin-api`)                                               |
| **Postgres + RLS**   | Durable state                                                                                                    | **Recommended** for rooms, membership, matches, results                                                                                           |

**Authorization for Realtime (docs-verified):** private channels (`<ref>-private:topic`) enforce RLS via policies on the `realtime.messages` table; public channels have no auth. Per docs, private channels require the project's "Allow public access" Realtime setting disabled, and channel authorization is cached per connection (refreshed on JWT change). **Implication:** room channels should be **private** with topic-scoped policies keyed to room membership — see data-model doc.

## 3. Recommended architecture

```mermaid
flowchart TB
    subgraph Client["Browser (static export)"]
        GA[GameApp / reducer]
        RM["src/game/multiplayer/* (pure engine)"]
        RC["Realtime channel client<br/>private: room:&lt;code&gt;"]
        SB[("supabase-js<br/>auth + functions + realtime")]
    GA --> RM
    RM --> RC
    RC --> SB
    SB -->|invoke| RAF["rooms-api Edge Function"]
    SB -->|channel join/ broadcast / presence| RT["Supabase Realtime"]
    RAF --> DB[("Postgres<br/>multiplayer_* tables")]
    RT -.->|RLS on realtime.messages| DB
```

### 3.1 Channel topology — Recommended

- **One private channel per room:** topic `room:<roomCode>` (or `room:<roomId>` — Decision required; code is friendlier, id is stabler if codes can be reused — recommend `room:<uuid>` internally with code only as the join handle).
- Channel events (broadcast): `lobby_state`, `player_joined`, `player_left`, `ready`, `match_starting` (seed + startsAt), `question_state`, `answer`, `standings`, `match_end`, `player_disconnected`, `player_reconnected`.
- Presence keys: `playerToken` → `{ displayName, role: host|member, status }`.
- **Not on the channel:** passcodes, auth tokens, other users' private data.

### 3.2 Privileged operations → new Edge Function `rooms-api` — Recommended

Mirror `admin-api` structure (single endpoint, discriminated `action`, allowlist, audit):

| action                      | purpose                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------ |
| `create_room`               | validate settings → insert room (hashed passcode) → return code                      |
| `join_room`                 | validate code/passcode/capacity/rate-limit → create membership → return player token |
| `leave_room`                | mark member left; cancel room if empty                                               |
| `set_ready` / `start_match` | lobby state transitions (host-only for start)                                        |
| `end_match`                 | host early-end                                                                       |
| `submit_result`             | validate + persist final scores → `game_sessions` for authed players                 |
| `room_state`                | reconnection resync (membership + match snapshot)                                    |
| `heartbeat`/presence assist | optional; presence may suffice                                                       |

Guests call it too — identity = anonymous session + player token, not `auth.uid()`. **Security note:** guest-authorized actions must be scoped by player token + membership row, never by trusting client-supplied user ids.

### 3.3 Match authority — Recommended: hybrid (server-seeded, client-scored, server-validated)

Options compared:

| Model                                                                    | Pros                                                                                                 | Cons                                                            | Verdict          |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------- |
| Client authoritative                                                     | Simplest                                                                                             | Any client can fake scores; unacceptable even for friends       | Rejected         |
| Fully server authoritative                                               | Strongest                                                                                            | Every answer = function call → latency + cost; poor game feel   | Rejected for MVP |
| **Hybrid: server seeds + validates; clients simulate deterministically** | Low latency; tampering bounded by server-side result validation; deterministic engine already exists | Requires careful determinism (seeded RNG, fixed question order) | **Recommended**  |

Hybrid rules:

- **Match start authority:** `rooms-api start_match` generates `matchSeed` + `startsAt` server-side; broadcast carries them. No client invents the seed.
- **Shared questions:** each client rebuilds `questions` via existing pure builders parameterized by `(deckId, pool config, seed)`. Requires adding a **seeded ordering option** to `buildQuestions` (currently uses `Math.random`-ish weakest-first shuffling — must verify determinism path; flagged as implementation work, not assumed).
- **Timer authority:** server timestamps in `match_starting`/`question_state`; clients render countdowns. For per-question deadlines, host broadcasts `question_deadline` computed from server `now` + configured `ms`; clients treat it as advisory for UX and the **result validator** uses server receive-times for sanity checks.
- **Answer submission:** broadcast `answer` events carry `{matchId, playerToken, questionIndex, answerHash or chosenIndex, clientResponseMs}`. First-write-wins per (player, question). ResponseMs is client-reported → **score validation at `submit_result` clamps implausible values** (e.g., responseMs < 0 or > question window → flag/clamp, don't silently trust).
- **Duplicate prevention:** per-player question index is monotonic; server/broadcast layer ignores repeats; `submit_result` rejects totals inconsistent with question count.
- **Score calculation:** deterministic per client for live display; **canonical score recomputed server-side** at `submit_result` from submitted per-question answers (or bounded-validated client totals if per-answer upload is too heavy — Decision required; recommend uploading compact per-answer arrays, they're small: ≤20 answers × few bytes).
- **Correct-answer reveal:** question data is already known to all clients (shared deck) — no secrecy needed; reveal timing is cosmetic.
- **Tie resolution:** deterministic — higher score, then lower total response time, then join order. **Decision required** to confirm.
- **Reconnection/late events:** `room_state` action returns authoritative snapshot; clients resync rather than replay events.
- **Client clock differences:** never used for scoring authority — only server `startsAt`/`endedAt` and per-answer server receive time matter.

### 3.4 Static-export invitation strategy — Verified compatible

- Invite URL: `${getSiteUrl()}?room=<CODE>` on `/`. The app reads the param on load (client-side, post-hydration — same class of handling as `?code=` on `/auth/callback`).
- **No new routes, no `generateStaticParams`, no SSR.** Query params on the single exported page are fully static-export safe.
- Edge case: `?room=` must be consumed once and stripped from the URL (history.replaceState) to avoid re-triggering on refresh loops — same pattern the callback page already uses for `?code=`.

### 3.5 Proposed module layout (future implementation)

```
src/game/multiplayer/
  types.ts        — Room/Match/Player types, event union
  rooms.ts        — pure: room code gen helpers, settings validation
  match.ts        — pure: seeded question builder wrapper, scoring, standings
  state.ts        — pure: lobby/match reducer (React-free, unit-testable)
  client.ts       — Realtime channel + rooms-api wrappers (browser-only)
src/components/Multiplayer*.tsx — lobby, create/join forms, results
app/components/GameApp.tsx — new Screen members (mpLobby, mpGame, mpResults)
```

Follows `src/game/` purity convention; only `client.ts` touches Supabase.

## 4. Data flow summary

```mermaid
sequenceDiagram
    participant H as Host client
    participant S as rooms-api (Edge)
    participant DB as Postgres
    participant R as Realtime channel room:X
    participant P as Player clients
    H->>S: create_room(settings)
    S->>DB: insert room+membership(host)
    S-->>H: {code, playerToken}
    H->>R: join private channel + presence
    P->>S: join_room(code, passcode?, name)
    S->>DB: validate + insert membership
    S-->>P: {playerToken}
    P->>R: join channel
    H->>S: start_match
    S->>DB: status=starting, matchSeed, startsAt
    S-->>H: ok → broadcast match_starting{seed,startsAt}
    R-->>P: countdown → in_progress
    loop each question
        P->>R: answer{idx,choice,ms}
        R-->>P: standings update (gossip)
    end
    P->>S: submit_result(answers)
    S->>DB: validate → game_sessions rows (authed) + match_players
    S-->>R: match_end → results screen
```

## 5. Limits & risks

| Risk                                  | Mitigation                                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Free-tier Realtime quotas/connections | Cap room size (8), idle expiry, document tier limits before launch                                                 |
| Project auto-pauses                   | Existing known issue; rooms simply unavailable while paused — surface "multiplayer unavailable" not crash          |
| Private-channel RLS setup complexity  | Requires `realtime.messages` policies + disabling public access — documented in data-model doc; test early (spike) |
| Determinism of question builder       | Must add seeded path to `buildQuestions`; unit-test same-seed→same-questions across clients                        |
| Guest abuse                           | Rate limits on join/create; hashed passcodes; token-scoped membership                                              |
| Broadcast is ephemeral                | Final truth always via `rooms-api` + Postgres; missed events healed by `room_state` resync                         |

## 6. Phase 0 feasibility spike — Verified results (2026-12-15)

**Status:** Executed live against project `wreywwcwmdqnyisnqnos` using the publishable key via a temporary `spike-realtime.mjs` script (not committed to the app; uses `@supabase/supabase-js` Realtime client directly).

**Procedure:** two independent channel subscriptions — (a) a **public** topic channel, (b) a **private** topic channel (`private:true` → `<ref>-private:<topic>`).

**Observed:**

| Probe                                                                      | Result                                                                                                  |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Public channel `broadcast` send/receive                                    | ✅ Delivered between the two clients                                                                    |
| Public channel `presence` sync                                             | ✅ Reached 2 tracked keys                                                                               |
| Private channel join (anon/publishable key, no `realtime.messages` policy) | ❌ `CHANNEL_ERROR` — `Unauthorized: You do not have permissions to read from this Channel topic …-priv` |

**Conclusions:**

- **Verified:** Broadcast and Presence work on this project today with the publishable key on **public** channels.
- **Verified:** Private channels are enforced — an unauthenticated/policy-less join is rejected. This confirms the hybrid architecture's authorization model is real, not theoretical: room channels **must** be private topics protected by `realtime.messages` RLS policies (or equivalent authorization), never public topics carrying match data.
- **Consequence for future implementation:** before any room channel ships, the project must (1) disable "Allow public access" for Realtime if not already, and (2) add `realtime.messages` SELECT/INSERT policies scoped to room membership. Guests will need a membership-verifiable identity for private-channel auth (supabase access token or a rooms-api-issued join credential) — **Decision required** in Phase 3/4 (see decisions doc U2 → resolved, new guest-auth question open).
- Public channels remain usable only for non-sensitive lobbies; **not acceptable** for match state.

**Deferred (unchanged):** free-tier Realtime quotas (U4), `buildQuestions` seeded-path check (U3), all multiplayer product decisions C2–C14.

## 7. Implemented realtime delivery (2026-12-15, perf hardening)

- Room channels are private topics named by `room_id`; membership is
  enforced by `realtime.messages` RLS via `is_room_channel_member()`.
- `rooms-api` emits `standings` (per accepted answer), `match_start`, and
  `match_end` broadcasts **after the DB commit** through
  `POST /realtime/v1/api/broadcast` (`EdgeRuntime.waitUntil`, fire-and-
  forget). Payloads are sanitized public shapes only.
- **Private broadcast auth:** the REST broadcast must carry a room
  member's JWT — the service-role key is silently dropped by
  `realtime.messages` authorization (verified live). The caller's token is
  forwarded; tokenless internal paths skip broadcast and rely on the
  `room_state` poll.
- Clients apply `standings`/`match_end` monotonically via the payload `t`
  timestamp; the 10 s `room_state` poll is reconciliation/fallback only.
- Client-side broadcasts remain for `lobby` and as an idempotent fallback
  for `match_start`/`match_end`; the client no longer broadcasts `standings`.

## 8. v1.1 additions (2026-12-16 — as built; deployed to production, rooms-api v12)

- **Mode-aware engine:** `mp-engine.js` (esbuild bundle of `src/game/mpQuestions.ts`) now builds both `speedrun` (MC) and `typeRomaji` (typed) question sequences from `settings.mode` + `settings.content`. Regenerate with `npx esbuild src/game/mpQuestions.ts --bundle --format=esm --outfile=supabase/functions/rooms-api/mp-engine.js` whenever `mpQuestions.ts` changes.
- **Answer key v2:** entries are `{i, label, options}` for MC or `{t:"type", label, accepted:[...]}` for typed. `accepted` romaji stays server-side; sanitized public questions carry `typePrompt` only.
- **Typed submission RPC:** `submit_mp_typed_answer` (migration `0008`, hardened `0009`) — same membership/window/ordering/timing/scoring invariants as `submit_mp_answer`, plus romaji normalization parity with client `normalizeRecallText`. `submit_mp_answer` rejects `t:"type"` entries (0009) so typed questions can't be answered via the MC path.
- **Content config:** `content.{kanaTypes,kanaRows,kanjiIds}` — kanaTypes ∈ basic/dakuten/handakuten/yoon; kanaRows ∈ vowels/ka…wa (yōon inherits base row); kanjiIds capped at 200. Validated by `validateRoomSettings` for both create and update_settings.
- **Native item ids:** typed questions use catalog-native ids (`hira-*`/`kata-*`/kanji char) so mastery + mistake grouping key correctly.
