# PHASE 04 — RESULTS AND POST-MATCH UX REDESIGN

**Status:** IMPLEMENTED LOCALLY (awaiting release verification)

## Objective

Turn results into a complete Match Summary: personal outcome, performance,
official standings, DNF list, learning review, room actions.

## Verified current behavior

- `MpMatchResults.tsx` is minimal (72 lines): `MpQuestionReview` +
  `MpStandingsList`. Results view lives inside `MultiplayerScreen.tsx`.
- Historical review (`match_detail` → `review[]`) supports per-question picks,
  typed `acceptedAnswers`/`typePrompt`, `isSelf` scoping.
- Practice integration: `practiceSetsFromDetail(match)` + `MpMistakesScreen`.
- Share Result exists (verify current implementation location/behavior).
- Today every ranked row (incl. forfeited) gets `rank` — Phase 02 changes this.

## Intended behavior

### Personalized header
States: `1st/2nd/3rd Place`, `Match Completed`, `You Surrendered`,
`You Forfeited`, `Match Ended Early`, `No Winner`. Driven by actual saved
`status`/`rank` — never infer a win for DNF players.

### Overview
Mode, deck/content, room name, match index, date, final score, answered,
correct, accuracy (only if data supports), duration (when `duration_ms`/`finished_at` exist).

### Final standings
Official finishers only: rank, name, score, correct/answered, duration.
Ordering = finalize order (score → finish time → name).

### Did Not Finish
Separate section: name, reason (Surrendered / Forfeited / Match ended early),
preserved score, questions completed, correct answers. **Not rank-sorted** —
order by score desc for readability but labeled non-competitive.

### Match summary IA
Four sections — Overview / Performance / Learning Review / Room & Match —
as tabs or expandable panels per existing design system; not one wall of text.

- Performance: correct/incorrect/answered, avg response time, fastest answer —
  **only metrics backed by stored data** (`response_ms` exists per answer;
  verify aggregates available or compute client-side from `review`/answers the
  caller is authorized to see).
- Learning Review: existing per-question review + Practice Missed Questions.
- Room & Match: room name, match index, Room History, Match History, Share
  Result, rematch state.

### Surrendered viewer
Clearly identified surrender; partial score/progress shown; review limited to
submitted answers; educational tone — learning progress not "lost".

### Share Result
Finishers share real placement; DNF shares outcome without rank/winner badge;
no private room data or answer keys.

## Layout

Desktop: compact header → two-column (personal result+performance | standings)
→ section nav → review → room actions. Mobile: stacked header, metric grid,
readable cards, collapsible sections, full-width primary action. Verify
320–1440 px, light/dark, reduced-motion.

## Files affected

`MultiplayerScreen.tsx` results view, `MpMatchResults.tsx` (likely expanded or
split into `MpResults*.tsx` components), `MpHistoryScreen.tsx` (match detail
reuse), share util if present, `mpApi.ts` types if new fields needed.

## Testing requirements

E2E: results for winner/loser/surrendered/forfeited/all-DNF/host-end;
review+practice still work; share text correctness; historical matches render
unchanged. Responsive screenshot QA.

## Acceptance criteria

- [x] Correct personalized header for every outcome incl. No Winner.
- [x] Finishers ranked; DNF grouped with reasons; no false podiums.
- [x] All four IA sections present and navigable.
- [x] Surrendered players keep educational review of their answers.
- [x] Share Result truthful for DNF.
- [x] Historical matches (pre-v2) render without regression.

## Risks

- Stats SQL (`my_stats`) may need alignment with finisher-only wins —
  coordinate with Phase 02.
- Old matches have ranks for forfeited players — UI should keep showing
  historical ranks as recorded (immutability) while new matches use DNF
  grouping; document the interpretation.

## Implementation notes / test results / remaining issues

### Implemented (local only — nothing committed/deployed)

- **`MpMatchResults.tsx`** expanded into the shared results kit used by BOTH
  the live results view and the historical match-detail screen:
  - `matchOutcome(me, standings, matchStatus)` → personalized header title +
    tone: `1st/2nd/3rd Place`, `Match Completed`, `You Surrendered`,
    `You Forfeited`, `Match Ended Early`, `Match in progress`, `No Winner`.
    Driven only by saved `status`/`rank`; a DNF player can never be labeled a
    winner and an all-DNF match reports "No Winner".
  - `splitStandings()` → finishers (`rank != null`, rank order) vs DNF
    (`rank == null`, score-desc, explicitly labeled non-competitive).
    Historical matches keep recorded ranks verbatim — pre-v2 forfeited players
    still appear as finishers, matching the immutability interpretation.
  - `dnfReason()` → Surrendered / Forfeited / Disconnected / Did not finish.
  - `MpResultsOverview` → placement, score, correct/answered, accuracy
    (answered>0 only), duration (`duration_ms` or `endedAt−startedAt`), mode,
    deck+content, match index, room, players, played-at.
  - `MpResultsPerformance` → answers timed / avg / fastest response, computed
    client-side from `review[].picks` where `isSelf && responseMs > 0`
    (server-stored per answer; nothing fabricated). Gated by
    `reviewHasTiming()` so the section/nav chip only render with real data.
  - `MpResultsStandings` → "Final standings" (finishers, `#rank`, score,
    correct/answered, duration) + separate "Did not finish" list.
  - `MpQuestionReview` rewritten (per-question picks, accepted answers,
    timing-aware).
- **`MultiplayerScreen.tsx`** results view rebuilt as Match Summary:
  eyebrow (`Match summary · room · #index`), outcome `<h1>`, lede stats,
  anchor-nav chips (Overview / Standings / Performance* / Learning review* /
  Room & match; *conditional), Overview+DNF note, standings aside,
  Performance, Learning review + practice CTAs (missed/all — unchanged
  logic), Room & match actions (Share result / Play again / Room history /
  Match history / Leave).
- **`shareResult()`** now branches on server `rank`/`status`: finishers share
  `#n`, surrenderers/forfeited share score-only truthful text. Previously it
  derived "rank" from array position — wrong for DNF post-Phase-02.
- **`MpHistoryScreen.tsx`** match detail reuses the same components under a
  `.mp-results--embedded` modifier (plain flow, no phantom grid rows);
  `shareDetail` outcome text aligned with `matchOutcome`.
- **`rooms-api/index.ts`**: `matchInfoFor` now includes `matchIndex`
  (`match_index` already selected) — additive payload field; `mpApi.ts`
  `MpMatchInfo.matchIndex?` normalized. UI omits `#n` when absent, so the
  field is safe before deploy.
- **`globals.css`**: `.mp-results__title--*` tones, `.mp-overview` grid,
  `.mp-result-standings` (+`--dnf` title/note), `.mp-results__nav`,
  `.mp-results--embedded`, perf rows, responsive stacking.

### Bugs found & fixed during verification

- **`mp-option--pending` never applied (Phase 03 regression):**
  `className={\`mp-option tactile${isPending ? "mp-option--pending" : ""}\`}`
  glued the class into `tactilemp-option--pending`. E2E pending-state test
  caught it (observer never saw the class). Fixed with leading space.
- **`mp-hist-chip` active state never applied (pre-existing):** same glued
  pattern `tactile${... "is-active"}` → `tactileis-active` in
  `MpHistoryScreen.tsx`. Fixed.
- **E2E selectors updated** for the new results header: `Match results` text
  → `.mp-results__title` in `tests/multiplayer.spec.ts` (2×) and
  `tests/mp-history.spec.ts` (2×). `Final standings`/`.mp-results__list`
  assertions still valid (classes preserved).

### Test results

- `npm run verify` — green: 0 lint errors (1 pre-existing AccountScreen
  warning), typecheck clean, 212/212 Vitest.
- `npm run build` — green, static export.
- `npx playwright test tests/multiplayer.spec.ts tests/mp-history.spec.ts
  --project=chromium` — **5/5 PASS** against the live backend (full 2-player
  match → new results UI, realtime standings, pending-state timing
  `guestClickToPendingMs: 24`, history row, room archive, match detail with
  new embedded results, security matrix).

### Remaining issues / limitations

- **Clean full Playwright suite rerun still owed** — earlier `test:e2e:build`
  was poisoned by a wedged process on :3000; only the mp specs were rerun.
- `matchIndex` populates only after `rooms-api` redeploy (additive; UI
  degrades gracefully until then).
- Surrendered/forfeited/all-DNF results variants can't be e2e-verified until
  the Phase 02 migration + deploy land (Phase 07 regression matrix).
- Responsive screenshot QA (320–1440, light/dark, reduced-motion) not yet
  performed formally — CSS follows existing breakpoints but deserves a pass.
- Performance section intentionally minimal (timed count / avg / fastest);
  no correctness-rate or streak metrics — none are stored server-side.
