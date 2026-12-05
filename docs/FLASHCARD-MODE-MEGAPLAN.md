# Flashcard Mode — Implementation Megaplan (v2, reviewed against code)

> Status: DRAFT v2 — supersedes v1. Reviewed line-by-line against `reducer.ts`,
> `types.ts`, `GameApp.tsx`, `SummaryScreen.tsx`, `guess.ts`, `feedback.ts`.
> v1's biggest flaw: it proposed a **parallel card-state slice** bypassing
> `questions[]`/`answers[]`. That would have forked the round engine and broken
> summary, mastery, bests, restart, and the timer for ~200 lines of duplicated
> reducer logic. v2 rides the existing pipeline instead.

## 0. What this feature is

A flashcard game, not a quiz. Each card:

- **Front**: large glyph (kana/kanji), audio button, deck/kind label
- **Flip** (tap, swipe-up, or `Space`): 3D rotateY reveals the **back**
- **Back**: full reference data — every reading, every meaning, the example
  word (kanji). Flashcards teach *recognition of everything*, unlike quiz
  which tests one answer at a time.
- **Grade yourself**: swipe left = Again, swipe right = Got it (or buttons,
  or `←`/`→`). Binary for v1.
- **Optional "Type to check" challenge** (setup toggle): instead of free
  flipping, the front shows a text input. Correct submit → reveal + grade
  correct. Wrong submit → reveal + grade incorrect (single submit, same
  anti-farming rule as guess mode). A "show answer" link grades Again.

## 1. Architecture decision (the important one)

**Cards ARE `QuizQuestion`s.** The existing round engine already does
everything a flashcard session needs:

| Need | Existing mechanism |
|---|---|
| Ordered card list | `state.questions` built by `freshRound` |
| Commit + score + combo + mistakes | `commitAnswerState` (shared by `answer`/`submitGuessText`) |
| Per-item mastery (kanji + kana) | GameApp `state.answers` effect — needs only `originDeckId`/`kind`/`isCorrect` on the record |
| Summary screen (missed list, stats) | reads `state.answers`/`mistakes`/`score`/`combo` — no `options` dependency |
| Bests/stats persistence | round-results effect keyed `deckId:mode:challenge` |
| Auto-advance after commit | `committed` → setTimeout `advance` (GuessScreen pattern, lines 55–61) |
| Progress HUD, timer, restart | `currentIndex`/`questions.length`/`tick`/`restartRound` |

A card is a `QuizQuestion` with `options: []`, `answerIndex: -1` (the `answer`
action's bounds guard makes it a safe no-op — nothing can pick an option that
doesn't exist), `prompt` = glyph, `promptHint` = deck/kind label, `speak` =
audio text, and a **new optional `card` payload** for the back face:

```ts
// types.ts — added to QuizQuestion
card?: {
  /** display readings: kana → [romaji]; kanji → on+kun romaji, deduped */
  readings: readonly string[];
  /** kanji meaning segments (kana: []) */
  meanings: readonly string[];
  example?: KanjiExample;
  /** kanji category label, e.g. "Numbers" — shown as a back-face tag */
  category?: string;
};
```

Type-challenge acceptance reuses the guess fields verbatim:
`typePrompt`, `freeTextAccepted`, `freeTextReadingAccepted`,
`freeTextCanonical` — populated only when `challengeMode === "type"`.
`answerLabel` = canonical reveal text (e.g. `"a"` for kana,
`"hon · book; origin"` for kanji).

**Flip state is component-local**, not reducer state. `flipped =
localFlip || state.committed`. Rationale: flipping is ephemeral UI with no
game consequence; putting it in the reducer adds actions/re-renders for
zero benefit. `committed` already forces the reveal (post-grade result view)
and triggers auto-advance. The only reducer additions are the three actions
in §3.

## 2. Modes, screens, config

```ts
// types.ts
GameMode  += "flashcards"
Screen    += "flashcardSetup" | "flashcards"

interface FlashcardConfig {
  deckId: RecallDeckId;            // DeckId | "mixed"
  poolFilter: RecallPoolFilter;    // "all" | "unmastered" | "weak" | "custom"
  customSetId: string | null;      // kanji only
  /** kanji only: which accepted-set the type challenge uses;
   *  null → "mixed" (meaning OR reading both accepted) */
  questionKind: PackQuizKind | null;
  /** "flip" = free flip + self-grade; "type" = type-to-check gate */
  challengeMode: "flip" | "type";
  sessionSize: RecallSessionSize;  // 10 | 20 | "all"
}
```

Naming: rename the `guess*` types/functions to `recall*`/`flashcard*`
(`guess.ts` → `recall.ts`, `GuessConfig` → `FlashcardConfig`,
`resolveGuessPool` → `resolveRecallPool`, `checkGuessText` →
`checkRecallText`, etc.). Mechanical rename, ~6 import sites. Keeps the
codebase honest — "guess" described the old quiz, not this feature.

**Guess quiz mode is removed entirely**: `GuessScreen`,
`GuessSetupScreen`, guess actions (`openGuessSetup`, `updateGuessPref`,
`startGuess`, `useGuessHint`), `guessHints`/`guessHintsUsed` state,
`GUESS_HINT_PENALTY`, the `hints` field on QuizQuestion (back face shows
all data — hints are obsolete). `submitGuessText` → renamed
`submitRecallText`, guard widened to the flashcards screen. This is the
"rewrite it all" the user asked for; type-answer survives as the
challenge toggle.

If you'd rather keep guess-quiz as a second mode, say so — but the plan
below assumes replacement (cleaner product, half the UI to maintain).

## 3. Reducer changes (`src/game/reducer.ts`)

New state fields (mirroring guess fields 1:1):

```ts
flashcardConfig: FlashcardConfig | null;
flashcardFrom: "lobby" | "deck" | null;
```

`AppAction` additions:

```ts
| { type: "openFlashcardSetup"; from: "lobby" | "deck" }
| { type: "updateFlashcardPref"; patch: Partial<FlashcardConfig> }
| { type: "startFlashcards"; now: number }
| { type: "gradeFlashcard"; correct: boolean; now: number }
| { type: "submitRecallText"; value: string; now: number }   // renamed submitGuessText
| { type: "showFlashcardAnswer"; now: number }               // "can't remember" → grade wrong
```

`gradeFlashcard` body — mirrors `submitGuessText` but self-graded:

```ts
const question = state.questions[state.currentIndex];
// guards: screen === "flashcards", !roundEnded, !committed, question?.card
const responseMs = now - (questionShownAt ?? now);
const record: AnswerRecord = {
  itemId: question.itemId,
  itemLabel: question.itemLabel,       // glyph
  chosen: action.correct ? "Got it" : "Again",
  correct: question.answerLabel,       // canonical reveal
  isCorrect: action.correct,
  responseMs,
  kind: question.kind,                 // drives kanji mastery kind
  originDeckId: question.originDeckId,
  hinted: false,
};
return commitAnswerState(state, record, action.correct, -3);
```

`commitAnswerState` already handles combo/score/lives/mistakes/answers —
no changes needed (`hintPenalty` branch becomes dead once guess fields are
removed; delete it).

`submitRecallText` = current `submitGuessText` with screen/mode guards
changed to `"flashcards"` and action renamed. Reuses `checkRecallText` +
`recallTextKind` unchanged.

`showFlashcardAnswer` = `gradeFlashcard{correct:false}` alias for the
explicit "show answer" escape (kept as separate action only for clearer
intent in logs; could fold into gradeFlashcard).

`freshRound`: replace the `isGuess` branch with `isFlashcards` —
`buildFlashcardQuestions(resolveRecallPool(config, ctx), config, ctx)`.
`roundScreenFor`: `"flashcards"` → `"flashcards"`.

Screen guards to update (each is a one-line list addition):
- `advance`: add `"flashcards"` — **critical**, auto-advance dies without it
- `tick`: add `"flashcards"` — round timer
- `answer`/`timeout`/`useGuessHint`: guess-only, delete or leave guarded-out
- `clearRoundFields`: drop guess fields, add `flashcardConfig: null,
  flashcardFrom: null` — but `startFlashcards` re-sets config after clearing
  (same pattern as `startGuess` lines 672–682)
- `restartRound` → `freshRound(state)` — needs `flashcardConfig` still set;
  it is, since `clearRoundFields` only runs on navigation actions, not
  restart. Same invariant guess mode already relies on.

## 4. `src/game/recall.ts` (renamed guess.ts) + `flashcards.ts`

`recall.ts` keeps, renamed: `resolveRecallPool`, `RecallContext`,
`RecallPoolEntry`, `normalizeRecallText`, `kanjiMeaningAccepted`,
`kanjiReadingAccepted`, `kanaAccepted`, `checkRecallText`,
`recallTextKind`. `GuessConfig` param types → `FlashcardConfig`.
`guessKind` → `cardKind` (alternating meaning/reading for kanji "mixed").

Delete from it: `kanaGuessQuestion`, `kanjiGuessQuestion`,
`buildGuessQuestions` (replaced by flashcard builders).

New `src/game/flashcards.ts`:

```ts
export function buildFlashcardQuestions(
  pool: readonly RecallPoolEntry[],
  config: FlashcardConfig,
  ctx: RecallContext,
): QuizQuestion[]
```

- Same ordering as `buildGuessQuestions`: `shuffle(pool).sort(level asc)`
  (weakest-first), `sessionSize` cap via `customSetTargetCount`, cycle small
  pools. **Extract this ordering into a shared `orderRecallPool(pool, ctx,
  sessionSize)` helper** so it isn't duplicated.
- Per item → `QuizQuestion`:
  - `itemId`, `itemLabel` = glyph, `prompt` = glyph, `speak` = audio text
    (kana → `entry.kana`; kanji → `entry.example.word` — matches
    `speakFor`/existing audio conventions), `originDeckId`
  - `promptHint` = e.g. `"Hiragana"` / `"Kanji N5 · 漢字"` (+ kind label for
    kanji type mode: "Type the meaning or reading")
  - `card` = back-face payload (§1)
  - `kind` = `cardKind(config, index)` for kanji (meaning/reading/mixed
    alternation drives mastery kind even in flip mode — keeps mastery
    balanced across kinds); `undefined` for kana
  - `answerLabel` = canonical reveal (`entry.romaji` /
    `"${meaning} · ${primaryReading}"`)
  - `options: []`, `answerIndex: -1`
  - type mode only: `typePrompt`, `freeTextAccepted`,
    `freeTextReadingAccepted`, `freeTextCanonical` — same three branches as
    `kanjiGuessQuestion` (meaning / reading / mixed), minus hints

Kana back face: `readings: [romaji]`, `meanings: []`, `example: undefined`.
Kanji back face: `readings` = all onyomi+kunyomi romaji deduped,
`meanings` = `meaning.split(/[;,]/).map(trim)`, `example`, `category` =
`KANJI_CATEGORY_LABELS[entry.category]`.

## 5. UI components

### `FlashcardSetupScreen.tsx` (replaces GuessSetupScreen)

Clone of current setup minus: choice-count group, answer-mode group.
Plus: **Challenge** segmented control — `Flip cards` / `Type to check`.
Keeps: deck picker (4 options incl. Mixed), pool filter, kanji
question-kind picker (meaning/reading/mixed — only affects type challenge
+ mastery kind emphasis), session size, dakuten toggle for kana decks,
empty-pool disabled state, card-count preview (`resolveRecallPool` length).

### `FlashcardCard.tsx` (presentational, pure)

```tsx
<div className="flashcard-scene">          {/* perspective */}
  <div className="flashcard-inner" style={{ transform: rotateY(flipped?180:0) }}>
    <div className="flashcard-face flashcard-face--front">…glyph, audio, hint…</div>
    <div className="flashcard-face flashcard-face--back">…readings/meanings/example…</div>
  </div>
</div>
```

`flipped` prop = `localFlip || state.committed`. CSS: `.flashcard-inner {
transform-style: preserve-3d; transition: transform .45s cubic-bezier(.2,.7,.3,1);
will-change: transform }`, faces `backface-visibility: hidden`, back face
pre-rotated `rotateY(180deg)`. Drag translate applied to `.flashcard-scene`
(wrapper), not the inner — keeps flip transform clean.

### `useCardGestures.ts` (new hook)

Pointer-events state machine attached to the scene element:

```
pointerdown → capture pointer, record {x,y,t}, setPointerCapture
pointermove → if dragging: dx,dy; write transform directly to element
              style (translateX + rotate ±8deg + direction-label opacity)
              — NO React state per move (60fps)
pointerup   → classify:
              !flipped && (dy < -56 || tap<12px)      → onFlip()
              flipped && !committed && |dx| > 72      → onGrade(dx>0)
              else                                    → spring back
```

Velocity flick: also grade on fast flick (`|dx|>30 && vx>0.5px/ms`) even
under distance threshold — feels right on phones. Lock input while
`state.committed` or within 450ms of last flip (ref timestamp) — prevents
grade-during-animation.

`touch-action: none` on `.flashcard-scene` only.

### `FlashcardScreen.tsx`

Layout:

```
TopBar (progress "Card n/N", score, combo — existing)
┌ flashcard-scene (gesture layer) ┐
│   FlashcardCard                  │
└──────────────────────────────────┘
[ grade row: Again | Got it ]   ← flip mode, visible when flipped && !committed
[ type input + submit ]         ← type mode, on front, always visible pre-commit
[ "show answer" link ]          ← type mode escape → showFlashcardAnswer
```

- Local state: `flipped`, `dragging` (via hook), `input` (type mode),
  `keyboardInset` (visualViewport pattern copied from GuessScreen 71–84)
- Reset `flipped`/`input` on `state.currentIndex` change (effect) —
  covers restart/advance
- Auto-advance: `committed && !roundEnded` → `setTimeout(advance, 700)`
  (flip) / `900` (type) — copied from GuessScreen 55–61
- Type mode: input auto-focus per card, IME `isComposing` Enter guard
  (GuessScreen 195–197), `enterKeyHint="go"`, disabled when committed
- Post-commit: card stays flipped showing back + result flash
  (`game-feedback--correct/wrong` pattern) + for type mode the canonical
  answer line
- Audio button on front (and back?) — front only, `speakJapanese(question.speak)`
- Keyboard (component-level `window.addEventListener`, mounted only on this
  screen): `Space` flip/advance-when-committed? — keep simple: Space flips
  pre-commit; `←`/`→` grade when flipped && !committed; `Enter` submits
  type form natively. Guard `INPUT`/`TEXTAREA` targets. `Esc`/`R` handled
  globally by GameApp.

### CSS (`app/globals.css`)

New block ~120 lines: `.flashcard-scene` (perspective: 1200px; flex center;
touch-action:none), `.flashcard-inner`, `.flashcard-face` (+`--front`/`--back`),
`.flashcard__glyph` (large font-kana), `.flashcard__readings`,
`.flashcard__meanings`, `.flashcard__example`, `.flashcard-grade` row
(two tactile buttons, Again=secondary/warm, Got it=primary),
`.flashcard-drag-hint` (direction label opacity via CSS var),
reduced-motion override (transition:none, no tilt), safe-area padding on
grade row. Reuse tokens/colors — no new palette.

## 6. Wiring changes

| File | Change |
|---|---|
| `app/components/GameApp.tsx` | import/render FlashcardSetup+Flashcard screens; tick effect screen list += `"flashcards"`; bests effect: `mode !== "guess"` → `"flashcards"`, `keyDeck` mixed check reads `flashcardConfig`; keyboard global: add `"flashcards"` to Escape/R branch (component owns Space/←/→/Enter) |
| `src/components/TopBar.tsx` | add `"flashcardSetup"`/`"flashcards"` wherever `"guessSetup"`/`"guess"` appear (progress label "Card n/N", back → lobby/setup) |
| `src/components/SummaryScreen.tsx` | `isGuess`→`isFlashcards`; label "Flashcards"; deck label from `flashcardConfig.deckId` (mixed→"Mixed decks"); "Adjust setup" → `openFlashcardSetup{from:"lobby"}`; confetti `accuracy>=80`; `speakFor` unchanged (itemId prefixes still work) |
| `src/components/LobbyScreen.tsx` / `DeckScreen.tsx` | guess card/button → "Flashcards" label + `openFlashcardSetup` dispatch |
| `src/game/feedback.ts` | rename `guessTextFeedback`→`recallTextFeedback`, guards → flashcards screen/mode; add `cardGradeFeedback(state, correct)` building `{action:{type:"gradeFlashcard"}, sfx, vibrate}`; delete guess-only guards |
| `src/game/save.ts` | **no change** (`kanaMastery` exists) |
| `playwright.config.ts` | uncomment/set `baseURL: 'http://localhost:3000'` + `webServer: { command: 'npm run dev', url, reuseExistingServer: !process.env.CI }` so `npx playwright test` works standalone |

## 7. Edge cases (final list)

1. Grade during flip animation → 450ms lock via ref timestamp + `committed` guard
2. Accidental drags → thresholds (tap <12px, flip-flick dy<-56, grade |dx|>72 or fast flick); unflipped horizontal drag = no-op
3. Double-grade → `committed` guard in reducer; buttons disabled post-commit
4. Type mode + manual flip → front input is the gate; card flips only via commit or "show answer" (no peek-flip — keeps challenge honest)
5. Long kanji back content → `.flashcard-face--back` internal `overflow-y:auto`; grade row outside scroll area
6. Tiny pools → cycle via `customSetTargetCount` (in `orderRecallPool`)
7. Empty pool → setup disables start
8. Mixed deck → `originDeckId` per question; mastery/seen credit origin; bests key `"mixed:flashcards"`
9. `extra:true` kanji → in "all" pool; no pack gating
10. Old saves → no schema change at all
11. Desktop → pointer events cover mouse; buttons + keyboard fully playable without gestures
12. Mid-card quit → ungraded card writes nothing (no AnswerRecord until grade)
13. Restart mid-flip → `freshRound` rebuilds; `flipped` resets via currentIndex effect
14. `answer` action safety → `options:[]` makes it a bounds-check no-op
15. IME composition (Japanese input on mobile keyboards) → `isComposing` Enter guard, copied verbatim
16. `clearRoundFields` wipes `flashcardConfig` — `startFlashcards` re-sets it post-clear (established pattern); `restartRound` preserves it (established invariant)

## 8. Phases

**P1 — logic**: rename guess→recall (types+guess.ts+imports); `FlashcardConfig`;
`orderRecallPool` extraction; `flashcards.ts` builders; `card` field on
QuizQuestion; delete guess actions/fields/hints from types+reducer.

**P2 — reducer**: new actions (`openFlashcardSetup`, `updateFlashcardPref`,
`startFlashcards`, `gradeFlashcard`, `submitRecallText`, `showFlashcardAnswer`);
freshRound/roundScreenFor/guards/clearRoundFields updates.

**P3 — wiring**: GameApp (screens, tick, bests key, keyboard), TopBar,
SummaryScreen, Lobby/Deck entries, feedback.ts.

**P4 — UI**: CSS, FlashcardCard, useCardGestures, FlashcardScreen,
FlashcardSetupScreen. Delete GuessScreen/GuessSetupScreen.

**P5 — verify**: `npm run lint`, `npm run build`, `tests/flashcards.spec.ts`
(flip reveals back; swipe/button grades; type correct+wrong+show-answer;
mixed attribution in localStorage; 360px viewport; reduced-motion),
Playwright MCP smoke on :3000.

## 9. Decisions

**Locked:**
- Cards ride `questions[]`/`answers[]` — no parallel state (the v1 fix)
- Flip state is component-local; `committed` forces reveal
- Binary self-grade v1; 3/4-grade Later™ (mastery levels already support it)
- Back face = full data; type challenge optional toggle; single-submit
- Guess quiz mode deleted; type-answer survives as challenge
- Weakest-first ordering, mastery, mixed attribution, save schema — all reused

**Open (defaults chosen, flag to override):**
- O1. Reverse cards (meaning→glyph)? Default: no, v1 front=glyph only
- O2. Keep numeric score/combo in flashcards? Default: yes (summary reuse)
- O3. Rename guess→recall everywhere? Default: yes (mechanical)
- O4. Auto-advance delay: 700ms flip / 900ms type (matches guess cadence)

## Appendix — reuse map

| Need | Location |
|---|---|
| Pool resolution, filters, weakest-first level | `src/game/recall.ts` (was guess.ts) |
| Type-answer acceptance + kind detection | `recall.ts` → `*Accepted`, `checkRecallText`, `recallTextKind` |
| Romaji normalization | `src/game/logic.ts` |
| Commit bookkeeping | `reducer.ts` → `commitAnswerState` |
| Mastery writes | GameApp answers effect → `recordKanjiAnswer`/`recordKanaAnswer` |
| Summary/bests/stats | `SummaryScreen.tsx`, GameApp round-results effect |
| Visual-viewport keyboard offset | `GuessScreen.tsx` lines 71–84 (copy to FlashcardScreen) |
| Auto-advance pattern | `GuessScreen.tsx` lines 55–61 |
| Feedback builders | `src/game/feedback.ts` |
