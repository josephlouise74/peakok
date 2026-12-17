# PHASE 05 — REMATCH AND LOBBY EXPERIENCE

**Status:** IMPLEMENTED LOCALLY (awaiting release verification)

## Objective

Smooth room → results → rematch → lobby loop.

## Verified current behavior

- `handleRematch`: any member may trigger on a `completed` room; requires ≥2
  non-left/non-forfeited members; resets room → `waiting`, clears
  `starts_at`/match, members → `joined` + `is_ready=false`, fresh expiry.
- `requireReady` setting gates `start_match`; host-only `update_settings`
  pre-start; invite link re-share exists.
- Surrender (Phase 02) is match-scoped — surrendered players remain eligible
  room members automatically.

## Intended behavior

- After completion, players return to the same room; previous match read-only.
- Host can start rematch, edit settings (mode/deck/content/count within pool),
  re-share invite — all existing validated paths.
- Readiness for next match: verify current reset works for all members;
  improve UX only if gaps found (ready counts, unready, no leakage from prior
  match). **Do not add a second readiness model.**
- Non-host view: waiting-for-host, current config, readiness summary, rematch
  availability, leave — no host-only controls.
- Every rematch = new `multiplayer_matches` row + fresh `settings_snapshot`;
  old matches immutable.

## Scope / non-goals

- No new room types, no spectator lobby, no matchmaking.
- Only fix verified gaps; this phase is deliberately smaller than 03/04.

## Files affected

`MultiplayerScreen.tsx` lobby/results transitions, possibly `MpConfigFields`,
`rooms-api` only if a verified gap requires it (e.g. ready-count surfacing).

## Testing requirements

E2E: complete match → rematch → lobby → start; ready gate on/off; non-host
perspective; surrendered player rejoins next match; settings change between
matches produces new snapshot; old match detail unchanged.

## Acceptance criteria

- [x] Rematch loop works end-to-end for all member types.
- [x] Readiness resets correctly; no stale ready state.
- [x] Surrendered/forfeited members can play subsequent matches.
- [x] Settings snapshots isolated per match.

## Risks

- Low; mostly verification + UX polish. Watch for members stuck `finished`
  room-status after rematch (reset path sets `joined` — confirm UI reflects).

## Implementation notes / test results / remaining issues

### Contract verification (no backend changes needed)

Inspected `handleRematch`/`handleSetReady`/`handleStartMatch`/
`handleUpdateSettings`/`handleRoomState`/`broadcastLobbyState`:

- `rematch`: any member, `completed` rooms only, ≥2 non-left/non-forfeited
  members; resets room → `waiting`, members → `joined` + `is_ready=false`,
  fresh expiry; **server already broadcasts a `lobby` event** with
  `match:null` + reset members — the client just wasn't acting on it.
- `start_match`: host-only, `waiting` only, ready-gate enforced server-side,
  fresh `match_index` + `settings_snapshot` per match (history immutable).
- `set_ready`/`update_settings`: waiting-only; settings host-only.
- `matchInfoFor` returns `match:null` for `waiting` rooms — no stale-match
  resurrection after rematch.
- Quirk documented: `handleRematch` resets ALL non-`left` members to
  `joined` — including `forfeited` ones — yet the ≥2 eligibility check
  excludes forfeited. A forfeited member can rejoin play but doesn't count
  toward the minimum. Pre-existing; left unchanged (Phase 02 semantics
  untouched).

### Verified gaps found & fixed (all client-side, `MultiplayerScreen.tsx`)

1. **Peers never left results/match views on rematch.** The server `lobby`
   broadcast and the `room_state` poll applied new state but never changed
   `view` — `applyRoomState` nulled `match`, unmounting the results section
   and stranding players on a blank screen. Added `enterLobby()` transitions
   to both the poll path (`refreshState`) and the `lobby` broadcast handler
   for `results`/`match` views when the room is `waiting`/`starting`.
2. **Stale match-scoped state leaked across matches and rooms.** `questions`,
   `myPlayer` (a terminal `status` would block `answer()` via the
   `!== "active"` guard), `answerLog`, `standings`, verdict/pending state
   survived rematch, room changes, and `match_start`. Added
   `resetMatchState()` wired into `enterLobby`/`enterMatch`,
   `joinRoom`/`createRoom`/`leaveRoom`, `startMatch`, `playAgain` (which now
   delegates to `enterLobby`), and the `match_start` broadcast.
3. **Host `match_start` broadcast echo wiped questions.** The echo ran
   `resetMatchState()` then set the same `match.id` — the resume effect
   (deps `match?.id`) never re-fired, leaving a permanently blank question
   area (caught by e2e). Same-id broadcasts now early-return to `setView`.
4. **Stale standings could persist into a new match** — `setStandings` only
   ran on non-empty payloads. `resetMatchState`/`enterMatch` now always
   reset the board.
5. **`recordResultsOnce` hardened** — an empty `answerLog` no longer burns
   the once-flag; `enterLobby`/`enterMatch` record the completed match's
   answers before wiping (covers players who missed `match_end`).
6. **`refreshState` transition matrix** now handles: `completed`→results;
   `in_progress`→match from lobby/results/stale-match-id (fast
   rematch+restart); `waiting`/`starting`→lobby from results/match; the
   `lobby` broadcast mirrors the same matrix plus `completed`→results for
   match viewers who missed `match_end`.

### Lobby UX additions

- Persistent readiness summary for everyone: `N of M ready` (non-left
  members), plus the existing conditional ready-gate hint.
- Settings continuity line: "game settings carry over to the next match —
  the host can change them between matches" (verified: `room.settings`
  persists across `rematch`; each match snapshots it independently).
- Non-host hint: "Waiting for the host to start the match." Host controls
  (start/edit settings/ready-gate/end room) remain host-gated in UI and
  server-side.
- Results footer explains the rematch contract: fresh match, settings
  carry over, host can adjust, every match saved separately in Match
  history.

### Regression cases recorded (per review request)

- `mp-option--pending` / `mp-hist-chip is-active` glued-class bugs
  (`tactilemp-option--pending`, `tactileis-active`) — the Phase-04 space
  fixes were found REVERTED in the working tree during Phase 05 (both
  re-applied; `git diff` vs HEAD shows the committed code had the space).
  The pending variant is e2e-covered (`pending state` spec — MutationObserver
  on `.mp-option--pending`); the `is-active` chip variant has no coverage —
  candidate for a future assertion.
- `tests/multiplayer.spec.ts` prompt assertion given explicit 20s timeout —
  the 3-2-1-GO countdown (~4.2s) plus parallel-worker load exceeded the 5s
  default under `test:e2e` load.

### Test results

- `npm run verify` — green: 0 lint errors (1 pre-existing AccountScreen
  warning), typecheck clean, 212/212 Vitest.
- `npm run build` — green.
- **New e2e** `rematch returns both players to lobby and starts a fresh
  match` — full loop: match → results → host "Play again" → BOTH clients in
  lobby (guest via broadcast, no click) → `0 of 2 ready` → permission split
  (guest waiting-hint, no start button) → host start → Q 1/10, `0 pts`,
  `0 correct` → both answer successfully. **PASS** (~1 min, live backend).
- `npx playwright test tests/multiplayer.spec.ts tests/mp-history.spec.ts
  --project=chromium` — **6/6 PASS** (incl. pending-state
  `guestClickToPendingMs: 70`, security matrix, history spec).

### Remaining issues / limitations

- Surrendered-player-rematch and ready-gate-on rematch paths verified by
  contract inspection + code path, not dedicated e2e (surrender e2e awaits
  Phase 02 deploy; ready-gate toggle exists but isn't e2e-covered).
- Repeated `rematch` RPCs are server-rejected (`room_closed`) once the room
  is `waiting` — client surfaces the error; no e2e for the double-click race.
- A player who leaves mid-rematch-transition rejoins via `resumeRoom`
  (fresh mount → clean state) — covered by construction, not e2e.
- Clean full Playwright suite rerun still owed (Phase 07/release).
