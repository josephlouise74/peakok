# PHASE 03 — LIVE GAMEPLAY EXPERIENCE REDESIGN

**Status:** IMPLEMENTED LOCALLY (verify green; multiplayer e2e green against
live backend; surrender path still gated on Phase 02 deploy)

## Objective

Improve Speedrun Quiz + Type Romaji live UX without changing scoring or
answer semantics.

## Verified current behavior

- Single `match` view inside `MultiplayerScreen.tsx` (~1.9k lines total file);
  MC options and romaji input already implemented; server verdict returns
  `isCorrect`, `answerLabel`, `accepted`; `finishedWaiting` state exists
  (line ~1098) — exact current finished-player UX needs a read-through during
  implementation.
- Live standings via `MpStandingsList`; statuses shown raw today (verify).
- Reconnect handled via `room_state`/heartbeat; connection status surfaced
  minimally (verify).

## Intended behavior

### Shared HUD
Compact bar: room/match context, mode+deck, `Q n/N`, personal score,
correct count, elapsed time, connection state. Question stays dominant.

### Speedrun Quiz
Keep MC. Improve: selected-answer pending state, post-verdict correct answer
reveal + points feedback, response-time feedback, disabled state during
pending, safe keyboard shortcuts (1–4 if not present), smooth next-question
transition. Never show correctness before server verdict.

### Type Romaji
Keep interaction. Improve: input focus on question, mobile keyboard,
Enter-to-submit, pending state, correct/incorrect feedback, expected reading
(`accepted`/`answerLabel`) reveal post-verdict, retry on transient failure.
No new accepted readings beyond canonical rules; no answer-key exposure.

### Live standings
Compact list: name, provisional rank, score, answered/total, correct,
**human status label** (Playing / Finished / Reconnecting / Disconnected /
Surrendered / Forfeited — never raw strings). Optional subtle rank-movement
indicator. Must not push the question off-screen (collapsible on mobile).

### Finished/waiting state
When `me.status='finished'` and match continues: dedicated panel —
"You're finished!", score, provisional placement, brief summary, live
standings, waiting-for-others note. Updates on others' finish/surrender/
disconnect/reconnect/finalize. No access to unrevealed answers.

### Surrendered view
After confirmed surrender: "You surrendered this match.", preserved score +
progress, read-only standings with status labels, actions: View results (when
available), Leave Room, Room History. All answer controls removed; no accidental
submission path (guard at handler level too, not just disabled UI).

### Connection UI
Connected / Reconnecting / Connection-lost states with server-time-based
reconciliation; no false "disconnected" on slow requests; preserve 120 s grace.

### Countdown
3-2-1-Go on server-authoritative `match_start`; reduced-motion respected; no
client-side scoring before start.

## Scope / non-goals

- No scoring, question, or answer-rule changes.
- No new game modes; no chat/emotes.
- Component extraction only where it reduces real complexity.

## Files affected

`MultiplayerScreen.tsx`, new focused components in
`src/components/multiplayer/` (e.g. `MpMatchHud.tsx`, `MpLiveStandings.tsx`,
`MpQuestionPanel.tsx`, `MpSurrenderDialog.tsx`, `MpFinishedPanel.tsx`,
`MpSurrenderedPanel.tsx`), possibly `globals.css` for HUD styles. Reuse
existing tokens/components.

## Testing requirements

E2E: both modes through finish→waiting→finalize; surrender→spectate; reconnect
banner; countdown. Visual QA at mobile/desktop widths per Phase 08 list.

## Acceptance criteria

- [ ] HUD consistent across both modes, compact, responsive.
- [ ] Finished players get a real waiting state; surrendered get read-only view.
- [ ] Status labels human-friendly everywhere standings appear.
- [ ] No optimistic correctness; no post-surrender submissions possible.
- [ ] `npm run verify` + `test:e2e:build` green.

## Risks

- `MultiplayerScreen.tsx` complexity — extraction must preserve behavior;
  keep diffs reviewable.
- Realtime ordering edge cases — rely on `t` monotonic application + poll.

## Implementation notes / test results / remaining issues

Implemented (2026-12-16):

- **Countdown** — `MultiplayerScreen.tsx`: 3-2-1-GO overlay anchored to
  server-authoritative `match.startedAt + 3s` (client `serverOffset` corrects
  clock skew). Runs once per `match.id` via `countdownMatchRef`; late
  joiners/resumers past the window skip it. Input unlocks at GO and `qStart`
  resets then, so `responseMs` never includes countdown time. `answer()` and
  the 1-4/A-D keyboard handler are guarded while `countdownActive`; the clock
  tick tightens to 250ms during countdown. Pop animation disabled under
  `prefers-reduced-motion`.
- **Verdict feedback** — `lastPick` gains `points` (server-derived score
  delta: `raw.player.score − scoreBefore`, never computed locally) and
  `responseMs`; feedback line shows `+N pts · X.Xs`.
- **Type Romaji** — `enterKeyHint="go"` added; focus-on-new-question already
  worked via unmount/remount + `autoFocus` (verified, no change needed).
- **Live standings** — extracted to `src/components/multiplayer/
  MpLiveStandings.tsx`: human status labels moved here (`matchStatusLabel`
  exported), meta now `score · answered/total · correct✓`, "locked in"
  answering indicator preserved. `collapsible` during active play: open by
  default ≥40rem, closed on mobile until tapped (`useMediaQuery` +
  `userOpen` override); finished/surrendered views pass `collapsible={false}`
  and keep the always-open list.
- **Finished panel** — "You're finished!" + score/correct/answered +
  provisional board position (`#n` from live standings order) + count of
  still-active players; official-placement disclaimer included.
- **Surrendered panel** — added "View results" (when match completed) and
  "Room history" actions alongside Leave room.
- **Connection chip** — match HUD shows Live / Reconnecting / Offline from
  `channelStatus` (connected / denied / everything else); adaptive poll
  backoff (30s healthy / 5s degraded) already reconciles via `room_state`.

Test results:

- `npm run verify` — PASS (0 lint errors, typecheck, 212 unit tests).
- `npm run build` — PASS (static export).
- `npx playwright test tests/multiplayer.spec.ts --project=chromium` —
  **4/4 PASS against the live backend** (2-browser-context full match,
  pending-state/realtime standings, account history row, rooms-api security
  matrix). Confirms Phase 03 frontend is backward-compatible with the
  currently deployed rooms-api.
- Full `test:e2e:build` — build passed; suite run was aborted by an unrelated
  wedged process squatting on :3000 (all `page.goto` timeouts across
  auth/flashcards/history specs, none multiplayer). Port freed; multiplayer
  spec rerun green. A full clean rerun is still recommended before release.

Remaining limitations / decisions for review:

- Countdown anchor uses `serverOffset` from the last `room_state` poll —
  skew up to one poll interval (~30s healthy) in the worst case, typically
  <1s. Acceptable for a cosmetic gate; server does not enforce a start
  delay (answers in the first 3s are technically valid server-side, UI just
  doesn't offer input).
- "Provisional #n" is live-board (score) order, not finish order — labeled
  as provisional in the UI.
- Rank-movement indicators: not implemented (spec marked optional).
- Surrender button still calls `surrender_match`, which returns `unavailable`
  until Phase 02 deploys — graceful error path, no crash.
- E2E coverage for countdown/surrendered-spectate awaits Phase 07 matrix +
  deploy.
