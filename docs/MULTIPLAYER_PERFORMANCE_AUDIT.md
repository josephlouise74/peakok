# Multiplayer — Performance Audit (answer pipeline)

Baseline measured 2026-12-15 against production `rooms-api` with disposable
anonymous rooms (probe: `mp-perf-probe.mjs`, n=20 `submit_answer` calls,
2 players × 10 questions, warm function).

## Measured baseline

| Metric                                       | Value                                                                           |
| -------------------------------------------- | ------------------------------------------------------------------------------- |
| `submit_answer` end-to-end (client→response) | **p50 ≈ 943 ms, p95 ≈ 1824 ms**                                                 |
| `getSession()` overhead (local)              | ~0.1 ms (negligible)                                                            |
| Click → any visual feedback                  | **none** — buttons only disable; no selected/pending state                      |
| Response → correct/incorrect shown           | ≈ API latency (immediate after await)                                           |
| Response → next question                     | +650 ms deliberate feedback beat                                                |
| Peer standings update                        | submitter's **client** broadcast after response (+1 client RTT), else 10 s poll |

## Pipeline trace

Click → `answer()` (`MultiplayerScreen.tsx`) → `submittedRef` guard +
`setAnswering(true)` (buttons disable, **no selection shown**) →
`mpApi` → `functions.invoke` fetch → Edge Function:

1. `auth.getUser(token)` — GoTrue API call
2. `select multiplayer_matches` (by id)
3. `select multiplayer_rooms` (existence only — redundant)
4. `select multiplayer_room_players` (membership)
5. `select multiplayer_match_players` (match entry)
6. `insert multiplayer_match_answers`
7. `update multiplayer_match_players` (+select)
8. `update multiplayer_room_players` (status/last_seen)
9. if finished: `select` all match_players + maybe `finalizeMatch` (heavy, once)
10. `select` standings board

≈ **9–10 sequential PostgREST/Auth round trips** per answer — the dominant
cost. No transaction wraps steps 6–8 (three independent statements; a crash
between them could skew counts — low probability, noted as residual risk).

Indexes are adequate (unique `(match_id, match_player_id, question_index)`,
`match_players(match_id)`, `room_players(room_id,user_id)`).

Realtime: peers depend on the **submitting client** to broadcast `standings`
after its API response returns — an extra hop and a single point of failure
(if that client's broadcast fails or it runs an old build, peers wait ≤10 s
for the poll). `match_start`/`match_end` are likewise client-broadcast;
`match_end` payload is empty so peers render whatever standings they last saw.

## Root causes

1. **No interaction acknowledgement** — the UI gives zero feedback between
   click and server response (~1 s of dead air). Feels frozen.
2. **~10 sequential backend round trips** — each PostgREST/Auth call is a
   network hop inside the function.
3. **Peer updates ride on the submitter's client** — extra hop + fragility.
4. 650 ms post-feedback delay before advancing (deliberate, but on top of
   everything else).

## Optimizations implemented

### Backend (`rooms-api`)

- Removed the redundant `multiplayer_rooms` existence select (membership
  check covers it).
- `getMember` + `match_players` fetch now run in **parallel**; the
  `match_players` update + `room_players` update run in **parallel**.
  Sequential round trips: ~10 → ~6.
- Added `durationMs` (server-measured handler time) to the `submit_answer`
  response for observability.
- **Server-side Realtime broadcast after commit** via
  `POST /realtime/v1/api/broadcast`: `standings` on every accepted answer,
  `match_start` on start, `match_end` (with standings + endedAt) inside
  `finalizeMatch`. Payloads are the same sanitized shapes clients already
  broadcast — no answer keys, passcodes, or PII. Sent via
  `EdgeRuntime.waitUntil` so it never delays the submitter's response, and
  only after the DB writes have committed.
- **Broadcast auth uses the caller's JWT**, not the service-role key:
  private-channel broadcasts are authorized against `realtime.messages`
  RLS, which the service key does not pass (verified empirically — service
  key broadcasts to private topics are silently dropped). The caller is
  always a room member, so its token satisfies `is_room_channel_member()`.
- Client-side `match_start`/`match_end` broadcasts kept as compatibility
  fallback; the client-side `standings` broadcast was removed (server is
  now the single source). Duplicates are idempotent snapshots.

### Client (`MultiplayerScreen`)

- New `pendingPick` state: set **synchronously** on click before the API
  call — selected option highlights immediately, shows a checking
  indicator, all options disable. No correctness is shown until the server
  verdict arrives.
- After verdict: chosen option marked correct/wrong, feedback bar, then
  advance (feedback beat reduced 650 → 500 ms).
- On failure: pending cleared, error shown, same question stays for retry
  (server resync unchanged).
- `aria-pressed` on options; live-region status text.
- Standings/match_end handlers ignore events older than the last applied
  server timestamp (`t` field) — out-of-order broadcast protection.
- Live standings now show per-player progress (`score pts · answered/total`)
  so peers see advancement even when the score is unchanged.

## Before / after

| Metric                         | Before                                            | After                                                                         |
| ------------------------------ | ------------------------------------------------- | ----------------------------------------------------------------------------- |
| Click → selection visible      | none                                              | **68 ms** (E2E, same-frame React update)                                      |
| Click → pending state          | none                                              | 68 ms (asserted < 1000 ms; target ~100 ms)                                    |
| `submit_answer` p50            | ~943 ms                                           | **~620 ms** (n=20, post-deploy probe run 2; run 1: 695 ms)                    |
| `submit_answer` p95            | ~1824 ms                                          | **~1507 ms** (n=20; run 1: 2403 ms — cold-start outlier)                      |
| Backend sequential RTs         | ~10                                               | ~6                                                                            |
| Click → authoritative feedback | ≈ API latency                                     | 914–1342 ms observed in E2E (excludes the 500 ms advance beat)                |
| Peer standings update          | submitter client broadcast (+1 RTT) or ≤10 s poll | **server broadcast at commit; ~976 ms observed end-to-end with polls aborted** |
| `match_end` payload            | `{}` (stale standings possible)                   | standings + endedAt                                                           |

E2E instrumentation (`tests/multiplayer.spec.ts`, "pending state" test):
the observer client's `room_state` polls were aborted during the peer-update
window and the update still arrived — proof of Realtime delivery, plus a
captured broadcast frame on the websocket. Metrics are printed as
`[mp-perf]` and recorded as test annotations.

## Remaining limitations

- `auth.getUser()` per request remains (required JWT verification).
- Answer insert + player update are separate statements (no multi-statement
  transaction) — a mid-flight crash could desync counts; the 23505 unique
  constraint prevents double-counting and `room_state` poll reconciles.
- Peer "who just answered" granularity is standings-level (score/answered
  counts); per-answer events were rejected to avoid leaking correctness.
- Compat `rooms-api` deploy must ship **after** the site (seed still sent
  until then — unchanged from previous task).
