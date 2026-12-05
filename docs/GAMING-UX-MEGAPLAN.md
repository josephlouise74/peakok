# Gaming UX & Flashcard Polish — Implementation Megaplan (v1)

Status: **Phase 0 + Phase 1 IMPLEMENTED (2026-12-05)** — lint and `npm run build`
pass; Playwright UI suite could not complete a clean run in this environment
(`next dev` hangs on this machine; firefox/webkit binaries not installed).
Re-run `npx playwright test` before merging.
Date: 2026-12-05
Scope: flashcard color/a11y fixes + phased gaming-experience improvements across all modes.

This plan consolidates the brainstorm from the flashcard color investigation and
game-feel review. Every phase is independently shippable; phases are ordered by
risk (lowest first) so each merge leaves the app in a better state.

---

## Review roster (strict review requested)

Each phase must be signed off by the relevant role before merge:

| Role | Reviews |
|---|---|
| **Staff engineer** | Reducer/state correctness, undo semantics, mastery side-effects, edge cases |
| **Senior engineer** | Component architecture, animation performance, gesture conflicts, test coverage |
| **Principal engineer** | Phase ordering, scope creep, dependency risk, whether each phase earns its complexity |
| **Product/design** | Whether each feature improves learning outcomes vs. novelty; color/contrast decisions |
| **Accessibility** | WCAG contrast, reduced-motion, screen-reader announcements, touch targets |

---

## Phase 0 — Flashcard color & contrast fixes (CSS only, ~1 file) — ✅ DONE

Implemented as: new `--accent-text` / `--success-foreground` tokens in both
themes; category tag uses `--accent-text`; "Got it" uses `--success-foreground`;
"Again" got a `--danger-surface` tinted background for dark-mode parity;
duplicate `.flashcard-face__hint` rule removed (class kept as a test hook).

Findings from the investigation; all fixes are token/CSS-level, no logic changes.

### 0.1 Category tag fails WCAG AA + dilutes accent meaning
`.flashcard-back__tag` uses `var(--accent)` (`#f97316` on `#ffffff` ≈ 3.0:1) at
0.8125rem/800 — below the 4.5:1 AA threshold, and orange is reserved for primary
actions everywhere else. Fix: switch to `var(--foreground)` at reduced weight, or
introduce `--accent-text` (a darkened orange, e.g. `#c2410c` light / `#fdba74`
dark) if the orange identity should stay. Decide in review.

### 0.2 "Got it" button uses the wrong foreground token
`.flashcard-grade__gotit` sets `color: var(--accent-foreground)` on a
`var(--success)` background. Works by coincidence today; add a dedicated
`--success-foreground` token (light: `#ffffff`, dark: `#1c1917`) in both theme
blocks and use it.

### 0.3 Dark-mode grade buttons aren't a matched pair
`--success`/`--danger` are pastels in dark mode, so filled-green "Got it" vs.
ghost-red "Again" reads as unbalanced. Options: (a) accept — positive CTA should
be louder; (b) give "Again" a tinted danger background (`color-mix` 12–16%) so
both are filled but semantically colored. Product call — recommend (b) for
visual parity.

### 0.4 Dedupe hint styles
`.flashcard-hint` and `.flashcard-face__hint` are identical rules on the same
element. Merge into one class.

### Files
- `app/globals.css` (theme tokens + flashcard section)

### Verification
- `npm run lint`, `npm run build`
- Manual: both themes, check contrast of category tag and both grade buttons
- Optional: add a Playwright assertion on computed color if we add a token test

---

## Phase 1 — High-impact, low-risk engagement — ✅ DONE

All five items shipped: mastery pips (`masteryLevel` prop → `CardBack`),
Again counter (`.flashcard-again`, unique itemIds), semantic haptic patterns
in `applyFeedback` (wrong answers now buzz too), `autoSpeak` config +
setup-screen Audio toggle + once-per-card reveal speech gated on `soundOn`,
and weak-review coverage: "Review weak kana" CTA for hiragana/katakana +
`startWeakRound` now uses `weakKanaIds` filtered by script prefix.

Everything here builds on systems already in the codebase: mastery maps
(`src/game/mastery.ts`), answers array → mastery effect (`app/components/GameApp.tsx`),
sfx combo pitch (`src/game/sfx.ts`), vibrate (`navigator.vibrate`), confetti.

### 1.1 Mastery pips on the flashcard back
Show the item's mastery level (0–4 dots) on `CardBack` so self-grading has a
visible consequence. Data is already in reducer state (`state.kanjiMastery`,
`state.kanaMastery`, `state.vocabMastery`) and flashcard answers already record
mastery via `originDeckId` attribution in GameApp.

- Need a resolver: `itemId`/`originDeckId`/`kind` → which mastery map + level
  (kanji uses `kanjiCombinedLevel`, kana/vocab use `.level`).
- Render as small dots or `Mastery ●●○○` text under the category tag.
- **Review question:** does showing mastery mid-round create anxiety or motivation?
  Recommend showing it — spaced-repetition apps do this and it reinforces the loop.

### 1.2 "N cards coming back" counter
Count remaining Again-graded cards in the current round (from `state.answers`
where `isCorrect === false`, or track a `againRemaining` field). Display in the
hint row: "2 cards will come back". Cheap, reinforces that Again ≠ failure.

### 1.3 Distinct haptic patterns
`navigator.vibrate` already fires on flip (8ms) and grade (10ms) plus a second
buzz in `applyFeedback` (12ms on correct). Make patterns semantic:
- correct: `[12]`; wrong: `[20, 40, 20]`; combo ≥3: `[15, 30, 15, 30, 60]`.
- Gate behind `navigator.vibrate` existence (already done) — no-op on desktop.

### 1.4 Auto-play pronunciation toggle
Setup-screen toggle (`FlashcardConfig` gets `autoSpeak?: boolean`, session-scoped
like the rest of the config — not persisted, matching existing convention).
On card mount / flip-to-back, call `speakJapanese(question.speak)` once.
Respect an existing sound-on pref if one exists (`state.soundOn`); check
`speech.ts`/`sfx.ts` for a mute flag and reuse it.

### 1.5 Extend weak-card review to flashcards and kana
`SummaryScreen` already has "Review weak kanji" / "Review weak words" /
"Study missed" — but only when `state.deckId` is set. Flashcard rounds with
`deckId: null` (mixed) and hiragana/katakana decks get no weak-review CTA even
though `weakKanaIds`/`weakVocabOppositeIds` exist. Add the CTA for those cases;
verify `startWeakRound` handles kana/vocab pools (it already branches on
deckId at reducer.ts:588 area — confirm coverage).

### Files
- `src/components/FlashcardCard.tsx`, `FlashcardScreen.tsx` (pips, counter, gestures)
- `src/components/FlashcardSetupScreen.tsx` (auto-speak toggle)
- `src/types.ts` (`FlashcardConfig.autoSpeak`, maybe `againRemaining`)
- `src/game/reducer.ts` (counter bookkeeping if not derived)
- `src/game/feedback.ts` or new haptics helper
- `src/components/SummaryScreen.tsx` (weak-review CTA coverage)
- `app/globals.css`
- `tests/flashcards.spec.ts` (extend)

### Verification
- `npm run lint`, `npm run build`, `npx playwright test`
- New tests: mastery pip rendering per deck type; again-counter accuracy;
  auto-speak respects toggle (mock `speechSynthesis`)

---

## Phase 2 — Game feel (animation & feedback polish)

### 2.1 Card deal animation
Peek card is static behind the scene. On advance, animate the current card
exiting toward the grade direction while the peek card scales up into place —
sells the "deck" metaphor. All motion must respect `useReducedMotion` (already
used in `FlashcardCard`).

### 2.2 Grade stamp / face wash
On commit, briefly tint the whole face (`--success`/`--danger` at ~12%) plus a
✓/↺ stamp that fades — stronger than the current 700ms text line alone.
Coordinate with `ADVANCE_MS_*` timing so the stamp peaks mid-window.

### 2.3 Combo escalation visuals
Sfx already escalates via `playSfx(name, combo)`. Mirror it: combo counter in
the top bar pulses at combo ≥3, screen-edge glow (box-shadow inset) at ≥5.
Keep subtle — this is feedback, not decoration.

### 2.4 Extra swipe gestures
Swipe up = reveal hint (flip mode), swipe down = replay audio. Must not conflict
with horizontal grade swipes — use dominant-axis detection; `drag="x"` currently
locks to x, so vertical gestures need either a second drag axis or tap-based
alternatives. **Staff review:** simplest safe version is on-card buttons/keys
only; true vertical swipe adds gesture-ambiguity risk on mobile.

### Files
- `src/components/FlashcardCard.tsx`, `FlashcardScreen.tsx`, `TopBar.tsx`
- `app/globals.css`, possibly `src/game/sfx.ts`

### Verification
- Playwright: grade → stamp visible → advance; reduced-motion path unchanged
- Manual mobile pass for gesture conflicts

---

## Phase 3 — Pedagogy upgrades (larger, needs product sign-off)

### 3.1 Three-grade Anki-style grading
Replace binary Again/Got-it with Again / Hard / Good / Easy mapping onto the
existing 4-level mastery scale (`MASTERY_MAX_LEVEL = 4` already exists).

- **This is the biggest change in the plan.** `commitAnswerState` is binary;
  `gradeFlashcard` action, `lastPick`, scoring (`pointsFor`), and mastery
  recording (`recordKanaAnswer`/`recordKanjiAnswer` take `correct: boolean`)
  all assume binary.
- Options: (a) extend actions with a `grade: 0|1|2|3` field and map to mastery
  deltas; (b) keep binary UI but derive Hard/Easy from response time.
- **Decision needed before planning in detail.** Recommend (a) with UI as
  4 buttons or a second swipe tier — but binary swipe is the current delight;
  adding a third zone risks accidental grades.

### 3.2 Fuzzy type-challenge feedback
`checkRecallText` knows *how* the answer matched. Return a closeness tier
(exact / close / wrong) and show "Close!" vs "Missed —" in the feedback line;
optionally accept near-misses with a smaller score bonus. Improves the type
mode without changing its gate.

### Files
- `src/game/flashcards.ts`, `src/game/reducer.ts`, `src/types.ts`,
  `src/components/FlashcardScreen.tsx`, `src/game/feedback.ts`
- `tests/flashcards.spec.ts`, `tests/vocab-opposites.spec.ts`

---

## Phase 4 — Meta / retention (defer until phases 0–2 prove out)

- **Session XP + level bar**: `pointsFor` already computes score; add an XP
  curve and persistent level in `SaveData` (new field → `save.ts` migration
  path needed; `save.ts` already has defensive `isRecord` parsing to extend).
- **Daily streak**: last-played-date + streak count in prefs; display on lobby.
- **Deck "due" badges**: count items where `weakXIds(save)` is non-empty per
  deck on `DeckScreen`/`LobbyScreen`.
- **Shareable score card**: static route or canvas-rendered image using the
  existing OG-image pattern (`app/opengraph-image.tsx`).

Each of these touches persistence — **staff review of `save.ts` migration and
versioning is mandatory** before any of them start.

---

## Phase 5 — Accessibility & polish backlog

- High-contrast theme option (also resolves 0.1 permanently).
- Screen-reader pass: grade results already use `role="status"`; verify pips
  and counters are `aria-hidden` or properly labeled.
- Reduced-motion audit for every new animation introduced above.

---

## Known risks / open questions for reviewers

1. **Undo-grade was brainstormed but is NOT in this plan.** It requires
   reversing `commitAnswerState` (score, combo history, answers pop) AND
   un-recording mastery, which is applied incrementally in GameApp's effect —
   not recomputed from `state.answers`. Doing it safely means either
   recomputing mastery from scratch on undo or deferring mastery writes.
   Recommend a dedicated spike before scheduling; excluded here deliberately.
2. **Mastery pips mid-round** could leak "the answer is hard" anxiety — product
   decision.
3. **3-grade vs binary** is the largest UX fork; do not start Phase 3.1 until
   3.2 and Phase 2 land and we have usage signal.
4. All new animations must go through `useReducedMotion`; `FlashcardCard`
   already establishes the pattern.

## Out of scope

- Backend/accounts, cloud sync, leaderboards (static export — no server).
- Changes to quiz/survival modes beyond shared components touched above.
- The already-implemented `FLASHCARD-UX-MEGAPLAN.md` items (do not re-litigate).

## Verification (every phase)

- `npm run lint`
- `npm run build`
- `npx playwright test` (tests in `tests/`)
- Manual: light + dark theme, mobile viewport (390px), desktop, reduced-motion
  emulation for anything touching `FlashcardCard`.
