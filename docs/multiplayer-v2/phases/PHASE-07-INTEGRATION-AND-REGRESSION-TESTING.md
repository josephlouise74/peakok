# PHASE 07 — INTEGRATION AND REGRESSION TESTING

**Status:** IMPLEMENTED LOCALLY (awaiting release verification)

## Objective

Prove the full v2 experience across both modes and the surrender matrix.

## Coverage plan

### Speedrun Quiz

Room start → countdown → question → pending → correct/incorrect feedback →
scoring → live standings → finish → finished/waiting → surrender path →
reconnect → completion → results.

### Type Romaji

Start → input focus/keyboard → correct typed answer → incorrect →
normalization → accepted alternatives → pending → verdict → score → finish →
surrender → historical review → practice integration.

### Surrender scenario matrix (all 17)

1. One of two surrenders; 2. one of eight; 3. host surrenders; 4. multiple
   surrender; 5. all surrender (No Winner); 6. one finishes + rest surrender
   (fwinner); 7. finished player cannot surrender; 8. surrendered cannot answer;
2. concurrent answer+surrender; 10. duplicate surrender; 11. disconnect
   instead; 12. reconnect in grace; 13. forfeit after grace; 14. host end match;
3. return to room; 16. rematch; 17. historical surrendered status unchanged.

### Ranking & statistics

Normal placement; tied scores; different finish times; surrendered; forfeited;
no-winner; single finisher; host-terminated; rematch isolation. Confirm:
surrender never wins/podiums, keeps partial score, identified outcome, no stat
distortion.

### Race/transaction

Answer insert + surrender update never partially succeed; duplicates don't
double-credit; finalization exactly once; late broadcast can't reverse terminal
state; stale events don't overwrite standings; poll restores truth.

### E2E

Independent browser contexts; anon guests + authed + host/member; mobile +
desktop viewports. Respect anonymous-auth rate limits; use existing fixtures;
no destructive prod-data tests.

## Commands

`npm run verify` → `npm run build` → targeted Vitest → `npm run test:e2e`
(Chromium, `--workers=2`, no concurrent runs) → responsive QA screenshots.

## Acceptance criteria

- [ ] All matrix scenarios pass or have documented external limitation.
- [ ] Existing `multiplayer.spec.ts`, `mp-history.spec.ts`,
      `lobby-layout.spec.ts` stay green.
- [ ] No regressions in solo modes (`npm run test`, `verify`).

## Implementation notes / test results / remaining issues

### Coverage matrix (what is actually proven)

| Scenario                                                                                   | Coverage                                                                                                                                                                                                                    | Result          |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Full lifecycle: create → join → start → play → results → rematch → lobby → match 2         | e2e `rematch returns both players to lobby and starts a fresh match`                                                                                                                                                        | PASS            |
| Speedrun Quiz full match, shared question sequence, realtime standings                     | e2e `race to results` + `pending state` spec                                                                                                                                                                                | PASS            |
| Type Romaji match: typed submit, verdict, scoring, results, learning review                | e2e `type romaji match` (new)                                                                                                                                                                                               | PASS            |
| Ready gate on rematch (server-enforced, readiness reset)                                   | e2e `ready gate … including after rematch` (new, API-level)                                                                                                                                                                 | PASS            |
| Host force-end → idle player forfeited → DNF results → rematch → re-play                   | e2e `host force-end …` (new)                                                                                                                                                                                                | PASS            |
| Forged answers / out-of-order / replay / non-member / capacity / passcode                  | e2e security matrix                                                                                                                                                                                                         | PASS            |
| History integrity across rematch (both match rows present, immutable)                      | ready-gate e2e `room_history` assert + `mp-history` e2e                                                                                                                                                                     | PASS            |
| `.mp-hist-chip.is-active` segment regression                                               | new assertions in `mp-history.spec.ts`                                                                                                                                                                                      | PASS            |
| Responsive/a11y spot QA: 390px + dark + reduced-motion through lobby/match/results/rematch | folded into force-end e2e (guest context) + `expectNoHorizontalOverflow`                                                                                                                                                    | PASS            |
| Lobby layout 1440/1280/390, typer 320px, survival/flashcards mobile                        | existing specs, full suite                                                                                                                                                                                                  | PASS            |
| Surrender matrix (all 17)                                                                  | **BLOCKED — production-only.** Migration `20261216130000` unapplied, `rooms-api` undeployed; `surrender_match` returns `unavailable`. Statically reviewed in Phase 02 (row-lock serialization, terminal guards, rank=null). | pending deploy  |
| Disconnect → grace → forfeit → reconnect                                                   | contract-verified (`effectiveStatus`, `DISCONNECT_GRACE_MS=120s`, heartbeat + adaptive poll); not e2e — grace window too long for suite                                                                                     | static/contract |
| All-DNF match ("No Winner")                                                                | reachable via host force-end with everyone active; no dedicated e2e — documented gap                                                                                                                                        | gap             |
| Answer+surrender race                                                                      | static only — `FOR UPDATE` row lock in unapplied migration                                                                                                                                                                  | production-only |
| `matchIndex` in results/history                                                            | needs `rooms-api` redeploy (additive field, UI degrades gracefully)                                                                                                                                                         | production-only |

### Defects found & fixed during Phase 07

1. **Dead "End room" button (pre-existing since multiplayer launch).** The
   lobby host button called `endMatch()`, which early-returns when `match`
   is null — and `match` is always null in a waiting lobby, so the button
   was a silent no-op. Removed it and added a working **host "End match"**
   control inside the match view (two-step confirm, reuses the existing
   deployed `finish_match force:true` contract). This also gave hosts their
   first real way to abort a stalled match.
2. **Glued-class regressions — third occurrence.** `mp-option--pending` and
   `mp-hist-chip is-active` were found reverted to `tactilemp-option--pending`
   / `tactileis-active` in the working tree again. Re-applied; both are now
   e2e-covered (`.mp-option--pending` MutationObserver spec, new
   `.mp-hist-chip.is-active` assertions). **Same sweep found two more glued
   sites in `MpHistoryScreen` (`mp-hist-badge--done` ×2) and six pre-existing
   committed sites outside multiplayer** (`admin-tab` ×3, survival ramp
   `segmented__btn` ×2, `topbar__menu-theme` ×1 — all missing the leading
   space, so active states never rendered). All fixed; aria attributes were
   always correct, so impact was visual-only.
3. **`answerAllTyped` helper stall** — unbounded `fill` retried forever when
   the form unmounted on the results transition; bounded waits added.
4. **Lobby member-sync timeouts under parallel load** — `.mp-member` count
   waits raised 20s→45s (broadcast-or-30s-poll reconciliation can exceed 20s
   when Realtime is degraded; standalone runs always passed).

### Test results

- `npm run verify` — green (0 lint errors, 1 pre-existing AccountScreen
  warning, typecheck clean, 212/212 Vitest).
- `npm run build` — green.
- **Full Chromium suite, first clean run: 70/70 PASS (4.3m, 2 workers)** —
  ran before Phase 07 test additions; covered auth, flashcards, history,
  lobby-layout, menu, mp-history, multiplayer (4 specs), privacy,
  survival-ui, typer, vocab-opposites.
- New/updated specs verified individually against the live backend:
  `type romaji match` PASS (37s), `host force-end … rematch` PASS (41s,
  incl. 390px/dark/reduced-motion guest), `ready gate … rematch` PASS
  (28s), `mp-history` with `is-active` assertions PASS (1.0m),
  `race to results` PASS standalone on the final build (37s).
- **Combined mp reruns blocked by external quota:** after ~25 suite
  executions today, Supabase anonymous-auth rate limit
  (`AuthApiError: Request rate limit reached`) plus rooms-api join
  throttling (429) failed 6 of 9 tests in an earlier combined run — all at
  sign-in/join, never in gameplay. The same run passed `mp-history`,
  `rematch`, and `pending state` (the latter confirming the
  `mp-option--pending` fix on the final build, 39ms). Across today's runs
  **every one of the 9 mp specs has passed on the current code** — they
  have simply never all fit inside one rate-limit window. A single clean
  9/9 combined run remains owed once the quota resets; failures are
  environmental, not regressions (node probe: create/join/room_state
  healthy when not throttled).
- **Post-Phase-06 retry (same day, later):** quota still saturated —
  combined `multiplayer + mp-history + lobby-layout` run: 11 passed / 7
  failed. All 6 `lobby-layout` failures were `page.goto`/guest-continue
  timeouts (app stuck on auth-loading while Supabase auth degraded);
  the rematch spec failed at three different points across retries
  (results wait → `.mp-feedback` wait while HUD showed "Reconnecting" →
  `create_room` never returning `.mp-code`), each consistent with
  rooms-api throttling rather than a code defect — the snapshot showed
  the second match actively progressing (Q 2/10, scores updating) during
  the feedback wait. No new code changes since the 70/70 suite; failures
  remain environmental. 9/9 combined run still owed.

### Remaining issues / limitations

- Surrender/DNF-rank-null/all-DNF/answer-vs-surrender-race verification is
  **production-only** until migration + `rooms-api` deploy (Phase 02 gate).
- ~~A single clean 9/9 combined mp-spec run~~ — **DONE (Phase 08 retry):
  `multiplayer.spec.ts` + `mp-history.spec.ts`, chromium, `--workers=2`:
  9/9 PASS in 3.1m** against the live backend on the current build.
  Prior failures confirmed environmental (auth throttling + a wedged
  `serve` process on :3000 — see Phase 08 §5).
- Disconnect/reconnect e2e impractical (120s grace); covered by contract +
  adaptive-poll code path only.
- Formal responsive **screenshot** QA (320–1440, light/dark, reduced-motion)
  is spot-checked via overflow assertions, not a full visual pass.
- The glued-class pattern has now reverted twice in the working tree —
  recommend a lint rule or CI grep (`tactile\$\{[^}]*\?\s*"[a-zA-Z]`) if it
  recurs.
