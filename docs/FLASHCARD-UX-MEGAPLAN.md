# Flashcard UX Megaplan — alignment, logic, and mobile experience

Scope: `FlashcardScreen`, `FlashcardCard`, `useCardGestures`,
`FlashcardSetupScreen`, flashcard CSS in `app/globals.css`, and the
flashcard-related paths in `src/game/flashcards.ts` / `reducer.ts`.

Decision recorded: **do not adopt `react-quizlet-flashcard`** — the in-house
system already covers flip + gestures + self-grade + type challenge +
mastery/mixed-deck pooling; the library would add a dependency and foreign
styling for no capability gain.

## Current-state findings

### UI / alignment

1. **Card height is viewport-fragile.** `.flashcard-scene` uses
   `height: min(60dvh, 24rem)` + `min-height: 16rem`. In landscape phones
   (~360–400px tall) `60dvh` ≈ 220px but `min-height` forces 256px — the
   card plus grade buttons can exceed the viewport and the page scrolls
   mid-round, breaking the app-like feel.
2. **No flex-fill layout.** `.flashcard-screen` is a plain centered column;
   the card doesn't claim the space between TopBar and the grade/type
   controls, so vertical rhythm varies by content and device.
3. **Back-face overflow has no scroll affordance.** `.flashcard-back`
   scrolls (`overflow-y: auto`) but gives no visual hint that content
   continues — vocab cards with meanings + opposite example can clip
   silently on short cards.
4. **Compact hint copy is wrong for touch.** `.flashcard-keys-hint` says
   "swipe or ←/→ to grade" — arrow keys don't exist on phones.
5. **Setup screen is a long scroll on mobile.** Five option groups sit
   above the Start button; on a 360px-wide phone the primary action can
   be below the fold.
6. **No persistent grade-zone affordance.** Swipe labels only appear
   mid-drag; first-time users may never discover horizontal grading.
7. **Minor:** no `touch-action: manipulation` on buttons (tap-delay /
   double-tap-zoom risk outside the card scene); card glyph lacks
   `aria-live` for screen readers; multi-touch second finger can hijack
   `drag.current` in `useCardGestures`.

### Logic

8. **`vocabPoolEntries("custom")` falls through to the weak branch** —
   in a mixed+custom session all 34 unseen vocab cards dilute the user's
   hand-picked kanji set. Kana does the same today (parity question —
   see Open questions).
9. **Vocab type challenge accepts romaji only.** `vocabAccepted` mirrors
   `kanaAccepted`; English-gloss typing would test meaning recall too
   (optional extension, mirrors kanji meaning/reading split).
10. **`recallTextKind` returns `"meaning"` for vocab type answers** —
    harmless (vocab mastery ignores `kind`) but semantically noisy in
    `AnswerRecord`s.
11. **Type-mode cards can't be peeked** (intended), but there's no way
    to reveal the answer except "Show answer" which commits a miss —
    correct by design, keep.
12. **Auto-advance is fixed 700/900ms** — fine, but consider a slightly
    longer flip-mode delay on compact screens so the back face is
    readable.

## Proposed changes

### Phase 1 — layout & alignment (CSS + small JSX)

- `.flashcard-screen { flex: 1; }` so it claims remaining viewport height
  inside `.app-main` (already `display:flex; flex-direction:column`).
- `.flashcard-scene`: replace fixed height with
  `flex: 1; min-height: 14rem; max-height: 24rem;` — card fills available
  space, shrinks in landscape, never forces scroll. Keep
  `width: min(100%, 26rem)`.
- `.flashcard-grade`, `.flashcard-type`, `.flashcard-show-answer`,
  `.flashcard-keys-hint`: pin to the bottom of the flex column
  (`margin-top: auto` on the last block or a footer wrapper) so controls
  sit at a stable position regardless of card size.
- `.flashcard-back`: add a bottom fade mask
  (`mask-image: linear-gradient(to bottom, black 85%, transparent)`) so
  scrollable content reads as scrollable; keep `overflow-y: auto`.
- Landscape media query (`max-height: 500px`): reduce card `min-height`
  to ~11rem and tighten gaps so card + controls fit without scroll.
- Buttons globally: add `touch-action: manipulation` to `.tactile` (or
  the button classes) to kill tap delay/double-tap zoom.
- `.flashcard-face__glyph` wrapper: add `aria-live="polite"` and an
  `aria-label` with `itemLabel` so card changes are announced.

### Phase 2 — gesture & interaction polish

- `useCardGestures.onPointerDown`: ignore when `drag.current` already
  exists (multi-touch guard).
- Show persistent subtle edge labels when flipped & unlocked
  ("Again ←" / "→ Got it" at low opacity) in addition to the drag-time
  labels — discoverability without clutter.
- Compact hint copy → "Tap to flip · swipe to grade".
- Optional: `navigator.vibrate?.(8)` on flip for haptic feedback
  (guarded, consistent with existing vibrate-on-correct).
- Type mode: keep input + Answer pinned together; verify keyboard inset
  padding still works after the flex layout change (re-test on a real
  soft keyboard / Playwright mobile viewport).

### Phase 3 — setup screen mobile

- Make `.flashcard-setup__start` `position: sticky; bottom: 0` with
  `background: var(--background)` + safe-area padding + top border, so
  Start is always reachable.
- Consider collapsing the five `option-group`s into a more compact
  layout on `<640px` (smaller gaps, `segmented--wrap` already wraps).

### Phase 4 — logic decisions (needs sign-off)

- **A. Vocab under mixed+custom:** recommend `vocabPoolEntries` return
  `[]` for `filter === "custom"` so custom sessions stay kanji-focused.
  (Kana parity: kana currently contributes weak-branch cards under
  custom — either align both or leave both; recommend aligning vocab
  only for now, revisit kana separately.)
- **B. Vocab type challenge:** optionally extend `vocabAccepted` with
  normalized English-gloss segments (≥3 chars, same rule as
  `kanjiMeaningAccepted`) so typing "small" also counts. Low risk,
  real UX gain for a vocab deck.
- **C. `recallTextKind` for vocab:** set `freeTextReadingAccepted` to
  the romaji set so typed romaji records `kind: "reading"` — cosmetic
  consistency with kanji records; mastery unaffected either way.
- **D. Advance delay:** bump flip-mode auto-advance 700→900ms on
  compact viewports only (match type-mode timing).

## Files to modify

- `app/globals.css` — flashcard layout/mask/touch-action/sticky-CTA rules
- `src/components/FlashcardScreen.tsx` — aria-live, compact hint copy,
  compact advance delay, optional flip haptic
- `src/components/useCardGestures.ts` — multi-touch guard, edge labels
  (dragLabel already supports "again"/"gotit"; add persistent variant)
- `src/components/FlashcardSetupScreen.tsx` — sticky start button class
- `src/game/flashcards.ts` — only if Phase 4 A/B/C approved
- `tests/flashcards.spec.ts` + `tests/vocab-opposites.spec.ts` — extend
  for any behavior changes (edge labels, custom-filter vocab exclusion)

## Verification

- [ ] `npm run lint`, `npx tsc --noEmit`, `npm run build`
- [ ] `npx playwright test --workers=2` (chromium at minimum; UI tests
      are viewport-sensitive)
- [ ] Manual mobile check: 360×740 and landscape (~740×360) — card fills
      space, no page scroll mid-round, grade buttons always visible,
      back-face scroll affordance visible on long vocab cards
- [ ] Manual desktop check: keyboard Space/←/→ grading unchanged,
      reduced-motion still respected

## Status: IMPLEMENTED (2026-12-05)

All phases shipped. Phase 4 decisions approved: A (vocab excluded from
custom pools), B (English meaning accepted in type challenge), C
(`freeTextReadingAccepted` set → `kind: "reading"` for romaji), D
(compact advance delay 900ms).

Verified: `tsc --noEmit`, `eslint`, `npm run build` clean;
`tests/vocab-opposites.spec.ts` 13/13 + `tests/flashcards.spec.ts` 8/8
pass on chromium. Firefox/WebKit projects need
`npx playwright install` before UI tests can run there (environment,
not code).

## Out of scope

- `react-quizlet-flashcard` adoption (rejected — see header)
- New flashcard modes (spaced repetition UI, deck builder) — separate
  feature
- Kana custom-filter parity change (flagged, not bundled)
