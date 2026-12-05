# MEGAPLAN — "Hulaan ang Meaning" (Guess the Meaning / Recall Mode)

> Status: **proposed — awaiting approval before implementation**
> Scope: new interactive quiz/recall game mode for Hiragana, Katakana, and JLPT N5 Kanji, built on the existing flashcard/mastery system.

---

## 0. How to read this plan

This document is the implementation contract. It is organized so each section can be executed independently:

- **Part A — Product requirements**: what the user can do.
- **Part B — Game logic design**: the pedagogy and rules (the "brain" of the feature).
- **Part C — Architecture**: files, types, data flow, state changes.
- **Part D — UI/UX spec**: mobile-first requirements.
- **Part E — Edge cases & failure modes**.
- **Part F — Task breakdown**: ordered, verifiable work items.
- **Part G — Risks, decisions, verification**.

Every design choice below cites the existing code it builds on. Nothing here reinvents what already works.

---

## Part A — Product requirements

### A.1 Deck & session setup (`GuessSetupScreen`)

| Control | Options | Notes |
|---|---|---|
| Deck | Hiragana · Katakana · Kanji N5 · **Mixed** | Mixed = one session drawing from all three pools |
| Pool filter | `all` · `unmastered` · `weak` · `custom set` | Custom-set option only when kanji are in the pool |
| Question kind (kanji only) | `meaning` · `reading` · `mixed` | Kana always asks for romaji |
| Answer mode | `choice` · `type` | Choice = 4 or 6 options |
| Session size | 10 · 20 · `all` | Default `all` (full eligible pool) |

Filter semantics:

- `all` — every quiz-eligible entry in the selected deck(s)
- `unmastered` — kana: `kanaMastery` level < 3 or never answered; kanji: `!isKanjiMastered()`
- `weak` — kanji: `weakKanjiIds()` (recent wrong or combined level ≤ 1); kana: answered-but-low-level, else unseen
- `custom set` — kanji only; reuses `customSets` / `customSelection` / `loadSetCharacters`

Empty resolved pool → start button disabled with "No cards match this filter".

### A.2 Gameplay (`GuessScreen`)

- Prompt card: large glyph (`font-kana`, `lang="ja"`), audio replay button, optional example-word hint line for kanji meaning questions
- **Choice mode**: tap or `1-6` keys; commit → feedback flash → auto-advance (~600 ms, existing `ADVANCE_MS` pattern)
- **Type mode**: single input, `Enter` submits, **one submit per question** — a wrong submit commits as incorrect and reveals the answer (no retry farming; consistent with MC scoring)
- **Kanji hints**: reveal On'yomi / Kun'yomi / Example word. Max 2 per question, −25 pts each, recorded on the `AnswerRecord`
- **HUD**: streak, score, `n/total` progress, combo
- Round end → existing `SummaryScreen` unchanged (score, accuracy, best combo, time, missed list, "study missed", bests/stats)

### A.3 Keyboard map (extend `GameApp.onKeyDown`)

| Key | Action |
|---|---|
| `1`–`6` | Pick MC option (choice mode only) |
| `Enter` | Submit type answer / advance after commit |
| `Space` | Replay prompt audio |
| `H` | Reveal next kanji hint |
| `R` | Restart round |
| `Esc` | Exit to deck/lobby |

Input-focused guard: keys `1-6`, `Space`, `Enter`, `H`, `R` are ignored while an `<input>` is focused *except* `Enter` inside the type field (submits) — mirror the existing `tagName === "INPUT"` early-return pattern.

---

## Part B — Game logic design (the pedagogy layer)

This is the part to think hardest about. The feature must feel like a real flashcard recall tool, not a dressed-up quiz.

### B.1 Question ordering — weakest-first (expanding retrieval practice)

- Resolve the eligible pool → order by mastery ascending, ties shuffled → each card appears **once** per session.
- Reuse `kanjiWeightedOrder` (`src/data/decks.ts`) for kanji; write `kanaWeightedOrder` against the new `kanaMastery` map.
- Rationale: failed and low-level cards resurface early (massed re-exposure of weak items), mastered cards trail. This approximates spaced repetition inside a single session without needing a full SM-2 scheduler — appropriate for this app's scale.
- Restricted pools smaller than the session cap: cycle the pool via the existing `targetCount` / `customSetTargetCount` pattern so a 3-kanji custom set still yields a full session.

### B.2 Distractor strategy — reuse verbatim, never weaken

MC distractors come from the **full dataset**, never the filtered pool (existing invariant in `buildQuestions` — a 3-card custom set would otherwise starve choices).

- Kana: tiered distractors — same gojuon `row` → same `type` → any; dedupe by `romaji` (`kanaQuestion`, decks.ts:97-117)
- Kanji meaning: same `category` first, then others; `uniqueOptions` dedupe (decks.ts:147-177)
- Kanji reading: exclude the target's **own readings** and any candidate whose `romajiVariants` intersect the correct answer's variant set (decks.ts:204-251) — prevents offering `nin` as a distractor for 人 when `nin` is also valid for the target via another reading path
- For `mixed` kind: alternate meaning/reading per question index (existing `questionKind === "mixed"` behavior)

**Implementation note:** `kanaQuestion`, `kanjiMeaningQuestion`, `kanjiReadingQuestion`, `kanjiReadingTarget`, `romajiVariantSet`, `uniqueOptions`, `readingCandidateTier`, `kanjiQuestion` are currently module-private in `decks.ts`. Export them (or move shared internals to `guess.ts` importing from `decks.ts`) rather than duplicating — distractor correctness is the highest-risk logic in the feature.

### B.3 Answer evaluation

| Mode | Deck | Accepted answers |
|---|---|---|
| choice | all | index-based (existing `answer` action) |
| type | kana | `entry.accepted` ∪ `romajiVariants(entry.romaji)` |
| type | kanji (reading kind) | all `kanjiAllReadings(entry)` romaji → `romajiVariants` each (same union as `kanjiTyperEntry`) |
| type | kanji (meaning kind) | normalized `meaning` + `;`/`,`-separated segments **≥3 chars** + explicit alias map |
| type | kanji (mixed kind) | union of meaning + all readings |

Meaning normalization: `trim → lowercase → strip punctuation → collapse whitespace`. Segment matching accepts e.g. "time" or "hour" for `time; hour`, but rejects fragments <3 chars ("to" from "to divide" is too ambiguous to accept).

**Alias map** (`MEANING_ALIASES` in `guess.ts`): start empty; add entries only where segment-matching is unfair (e.g., a kanji whose meaning is "big; large" — decide whether both segments are acceptable; they are). Keep the map data-driven and commented.

### B.4 Commit & feedback semantics

- One commit per question. MC pick or type submit → `committed = true` → colored option/input feedback → auto-advance.
- Wrong type submit: input shows the correct answer inline (reuse `revealKana`/`answerLabel` reveal pattern), counts as incorrect — identical outcome to a wrong MC pick.
- Timeout: Guess mode has **no per-question timer** by default (recall practice, not sprint). Optional `timer` config can be added later via `questionDeadline` — do not build it now.

### B.5 Mastery integration (the critical wiring)

The existing pipeline: reducer appends `AnswerRecord`s to `state.answers` → `GameApp` effect writes `seenCorrect`, `kanjiMastery`, deck `mastery`% → `syncSave` mirrors into reducer state for pool resolution.

Changes required:

1. `AnswerRecord` gains `originDeckId?: DeckId` and `hinted?: boolean`.
2. `QuizQuestion` gains `originDeckId?: DeckId` (set for every guess question; `undefined` = current deck for legacy rounds).
3. The mastery effect resolves the effective deck as `answer.originDeckId ?? state.deckId`.
4. **Kana mastery (new)**: `SaveData.kanaMastery: Record<string, KanaItemMastery>` — same `{level, correct, wrong, lastSeen}` shape as `KanjiKindMastery` but single-kind (romaji only). New helpers in `mastery.ts`: `recordKanaAnswer`, `kanaLevel`, `kanaWeakIds`. `mergeSave` defaults `kanaMastery: {}` — additive, no migration version bump.
   - `recordKanaAnswer` mirrors `recordKanjiAnswer` semantics exactly: correct → `min(4, level+1)`; wrong → `1` if previously answered else `0`.
   - Item id = `KanaEntry.id` (`hira-*`/`kata-*`).
5. Kanji: unchanged — `recordKanjiAnswer(save.kanjiMastery[character], question.kind, correct, now)`. The guess builder must set `kind` on every kanji question (existing `kanjiQuestion` already does).
6. `seenCorrect[originDeck]` updated per answer → feeds kana `unmastered` filter and deck mastery %.
7. Session `bests`/`stats`: key = `guess:<deckId>:<kind>:<mode>` e.g. `guess:mixed:meaning:mixed`… simplify: `resultKey` already produces `deckId:mode:challenge`; for guess use `deckId = "mixed"` for mixed sessions, `mode = "guess"`, `challenge = kind` — no changes needed to `resultKey` if we set `state.deckId` appropriately. **Decision:** for mixed sessions set `state.deckId = "kanji-n5"`? No — `deckId` is typed `DeckId` and drives deck-specific UI. Instead keep `state.deckId` = the *primary* selected deck for UI, and rely on `originDeckId` for per-item writes; for `bests`/`stats` keys use a synthetic key built in the summary effect (`guess:mixed` when the config deck is mixed). Add `guessConfig` to state so the summary effect can compute this.

### B.6 Scoring

- Base: `pointsFor("speedrun", combo, responseMs)` for both modes (speed bonus rewards recall speed — desirable).
- Hint penalty: −25 per revealed hint, applied at commit time if `hinted`.
- Combo/streak: reuse `combo`/`bestCombo`; HUD labels it "streak".
- No lives, no ramp, no timer — Guess is a calm recall session.

### B.7 Session lifecycle

```
lobby/deck → GuessSetupScreen (openGuessSetup)
  → startGuess → freshRound branch: mode="guess", buildGuessQuestions()
  → GuessScreen (quiz-style round state: questions/currentIndex/committed/answers/mistakes)
  → finishRound → SummaryScreen (existing)
  → Play again → restartRound (rebuilds questions — new shuffle, fresh weakest-first order)
```

`mode` value: add `"guess"` to `GameMode`; `RoundMode` stays `"speedrun" | "survival"` (guess scores via speedrun curve). `roundScreenFor` maps guess → `"quiz"` screen OR a dedicated `"guess"` screen — **decision: dedicated `"guess"` screen value** so `GuessScreen` can own type-input/hint UI without forking `GameScreen`; `answer`/`advance` guards must accept `screen === "guess"` alongside `"quiz"`/`"survival"`.

---

## Part C — Architecture

### C.1 New files

| File | Responsibility |
|---|---|
| `src/game/guess.ts` | `resolveGuessPool()`, `buildGuessQuestions()`, `checkGuessText()`, `guessAcceptedAnswers()`, `normalizeMeaning()`, `MEANING_ALIASES`, kana weighting |
| `src/components/GuessSetupScreen.tsx` | Setup UI (deck cards, segmented filters, mode pickers) |
| `src/components/GuessScreen.tsx` | Round UI: prompt card, MC options OR type input, hint buttons, HUD |
| `tests/guess.spec.ts` | Playwright coverage (dir exists but is empty — create spec) |

### C.2 Modified files

| File | Change |
|---|---|
| `src/types.ts` | `GuessDeckId`, `GuessConfig`, `GuessPoolFilter`, `GuessAnswerMode`; `QuizQuestion` +`originDeckId`/`freeTextAccepted`/`freeTextCanonical`/`hints`; `AnswerRecord` +`originDeckId`/`hinted`; `AppState` +`guessConfig`, `guessHintsUsed`; `SaveData` +`kanaMastery`; actions `openGuessSetup`, `updateGuessPref`, `startGuess`, `submitGuessText`, `useGuessHint` |
| `src/game/mastery.ts` | `KanaItemMastery` helpers: `recordKanaAnswer`, `kanaLevel`, `kanaWeakIds` |
| `src/data/decks.ts` | Export question-builder internals (or accept an injectable builder) |
| `src/game/reducer.ts` | New actions; `freshRound` branches on `mode === "guess"`; `submitGuessText` → builds `AnswerRecord` + commits; `useGuessHint` → marks hint, records penalty flag; `answer`/`advance`/`timeout`/`tick` guards accept `"guess"` screen |
| `src/game/save.ts` | `kanaMastery` in `defaultSave` + `mergeSave` |
| `app/components/GameApp.tsx` | Render setup/game screens; mastery effect handles kana + `originDeckId`; keyboard shortcuts; summary `resultKey` for mixed |
| `src/components/LobbyScreen.tsx` | "Guess" entry card (all decks) or per-deck card |
| `src/components/DeckScreen.tsx` | Optional per-deck "Guess" mode card |
| `app/globals.css` | Guess styles on existing tokens (type-input row, hint chips, streak HUD) |

### C.3 Key type sketches

```ts
export type GuessDeckId = DeckId | "mixed";
export type GuessPoolFilter = "all" | "unmastered" | "weak" | "custom";
export type GuessAnswerMode = "choice" | "type";

export interface GuessConfig {
  deckId: GuessDeckId;
  poolFilter: GuessPoolFilter;
  customSetId: string | null;
  questionKind: PackQuizKind | null; // kanji only
  answerMode: GuessAnswerMode;
  choiceCount: 4 | 6;
  sessionSize: number | "all";
}

// QuizQuestion additions
originDeckId?: DeckId;
freeTextAccepted?: readonly string[];  // type mode: full accepted set
freeTextCanonical?: string;            // reveal string
hints?: {
  on?: readonly string[];    // onyomi romaji list
  kun?: readonly string[];   // kunyomi romaji list
  example?: KanjiExample;
};

// AnswerRecord additions
originDeckId?: DeckId;
hinted?: boolean;
```

`buildGuessQuestions` returns `QuizQuestion[]` where:
- `options`/`answerIndex`/`answerLabel` are populated for choice mode
- `freeTextAccepted`/`freeTextCanonical` populated for type mode (options may be empty or a single display string — `GuessScreen` branches on `answerMode`, not on options.length)
- `kind` set for kanji (drives mastery kind + hint eligibility)
- `originDeckId` always set

### C.4 Data flow

```
GuessSetupScreen ──startGuess──▶ reducer: resolveGuessPool → buildGuessQuestions
        │                              │ (uses state.kanjiMastery/kanaMastery/seenCorrect/customSets)
        ▼                              ▼
   state.guessConfig            state.questions/currentIndex/...
                                        │
GuessScreen ──answer(optionIndex)───────┤  (choice mode — existing action)
             ──submitGuessText(text)───┤  (type mode — new action, resolves via checkGuessText)
             ──useGuessHint()──────────┤  (kanji only — sets question.hinted, penalty)
                                        ▼
                              advance → finishRound → SummaryScreen
                                        │
              GameApp effect on state.answers:
                recordKanjiAnswer / recordKanaAnswer → save.*Mastery
                seenCorrect[originDeck] update → mastery % recompute
```

---

## Part D — UI/UX spec (mobile-first, non-negotiable)

- **Touch targets ≥ 48 px**; options full-width stacked on mobile (existing `.options`/`.option-btn` already comply — reuse)
- **On-screen keyboard**: copy `TypeRomajiScreen`'s `visualViewport` resize/scroll listener and `--typer-bar-offset` sticky-bar pattern so the input row clears the keyboard; apply `paddingBottom: keyboardInset` to the screen root
- **Input attrs**: `autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" inputMode="text"`; `lang="ja"` on glyphs
- **Focus management**: auto-focus type input on mount and after each `advance`; `preventScroll` on focus
- **Haptics**: `navigator.vibrate?.(12)` correct; `[40,60,40]` wrong (existing patterns in feedback.ts / timeout handler)
- **Audio**: `Space` or button → `speakJapanese(question.speak)`; auto-play once per question for kanji (example word) and kana (glyph)
- **Reduced motion**: respect `prefers-reduced-motion` for any new transitions (mirror `REDUCED_MOTION_QUERY` usage)
- **Safe areas**: sticky HUD respects `env(safe-area-inset-bottom)`
- **No hover-dependent affordances**; all controls reachable in the bottom thumb zone
- **Verified viewport**: 360 px portrait primary; check 640–1024 px landscape doesn't break layout
- Reuse classes: `screen`, `prompt-card`, `options`, `option-btn`, `segmented`, `mode-card`, `mastery__bar`, `btn-primary`, `btn-secondary`, `icon-button`, `game-feedback`, `font-kana`. New classes prefixed `guess-`.

---

## Part E — Edge cases & failure modes

| # | Case | Handling |
|---|---|---|
| 1 | Ambiguous readings (人/入→`nin`, 日→`hi/bi/ka`) | Reuse existing distractor filter: exclude own readings + romaji-variant collisions (decks.ts:213-229) |
| 2 | Kana romaji collisions (じ/ぢ→`ji`, を/お→`o`) | Harmless — options are strings; type mode accepts either via `accepted[]` |
| 3 | Meaning segment too permissive ("to" <3 chars) | Reject segments <3 chars; alias map stays small/explicit |
| 4 | Tiny custom set starves distractors | Distractor pool = full dataset always (existing invariant) |
| 5 | Mixed-deck `itemId` collisions | Impossible: kana ids script-prefixed, kanji = character; `originDeckId` disambiguates writes |
| 6 | Type mode + meaning question confusion | Prompt label reads "Type the meaning or reading" when accepted set includes both |
| 7 | Hint abuse | Kanji-only, max 2/question, −25 pts each, `hinted` on AnswerRecord shown in summary |
| 8 | `extra: true` kanji (e.g. 週) | Included in `all`; Guess does not gate on pack unlocks (practice ≠ progression) |
| 9 | Old saves without `kanaMastery` | `mergeSave` defaults `{}` — additive field, no version bump |
| 10 | Type input during IME composition | `isComposing`/`keyCode 229` guard on Enter; `lang` unset on input (romaji is ASCII) |
| 11 | speechSynthesis unavailable | `speakJapanese` already no-ops silently |
| 12 | Pool resolves to <4 unique MC options | Cannot happen — distractor pool is full dataset; but guard: if `options.length < 2`, skip question at build time |
| 13 | `submitGuessText` on committed/ended round | Guard mirrors `answer` action guards (screen, roundEnded, committed, valid question) |
| 14 | Restart mid-round (`R`) | `restartRound` → `freshRound` rebuilds via `buildGuessQuestions` — verify `guessConfig` survives `clearRoundFields` (it must NOT be cleared; add to the preserved set) |

---

## Part F — Task breakdown (ordered, each independently verifiable)

**Phase 1 — Data & logic foundation**
1. `src/types.ts` — all new types, `QuizQuestion`/`AnswerRecord` extensions, actions, `AppState.guessConfig`, `SaveData.kanaMastery`
2. `src/game/mastery.ts` — `recordKanaAnswer`, `kanaLevel`, `kanaWeakIds` (+ unit-testable pure functions)
3. `src/data/decks.ts` — export question-builder internals needed by guess.ts
4. `src/game/guess.ts` — `resolveGuessPool`, `buildGuessQuestions`, `checkGuessText`, `guessAcceptedAnswers`, `normalizeMeaning`, `MEANING_ALIASES`
5. `src/game/save.ts` — `kanaMastery` default + merge

**Phase 2 — State machine**
6. `src/game/reducer.ts` — `openGuessSetup`, `updateGuessPref`, `startGuess`, `submitGuessText`, `useGuessHint`; extend `answer`/`advance`/`tick`/`timeout` guards for `"guess"` screen; `freshRound` guess branch; ensure `clearRoundFields` preserves `guessConfig`
7. `app/components/GameApp.tsx` — mastery effect: kana writes + `originDeckId` attribution + `hinted` passthrough; keyboard shortcuts; summary key for mixed; render new screens

**Phase 3 — UI**
8. `src/components/GuessSetupScreen.tsx`
9. `src/components/GuessScreen.tsx` (MC + type + hints + HUD + visualViewport handling)
10. `app/globals.css` — `guess-*` styles
11. Entry points: `LobbyScreen` guess card; optionally `DeckScreen` mode card

**Phase 4 — Verification**
12. `tests/guess.spec.ts` — Playwright: setup → MC round → summary; type round wrong/right; hint penalty; mixed attribution (check localStorage `kanaMastery`/`kanjiMastery` keys); mobile viewport (360px)
13. `npm run lint` → `npm run build` → `npx playwright test`
14. Manual QA via Playwright MCP on `npm run dev`: full session per deck, mixed session, each filter, both answer modes

---

## Part G — Risks, decisions & verification

### G.1 Decisions already made (from spec review)

| Decision | Choice | Rationale |
|---|---|---|
| Kanji type mode | meaning + readings both accepted | User choice; alias/segment normalization handles ambiguity |
| Kana mastery | new per-item `kanaMastery` levels | Enables real weak/unmastered filters + 0–4 mastery parity with kanji |
| Mixed deck | one session, per-card `originDeckId` attribution | Single flow; mastery credits correct origin deck |
| Custom sets | kanji only | Kana custom sets = future work, not this feature |
| Type mode retries | single submit | Prevents answer farming; matches MC commit semantics |
| Hints | kanji only, max 2, −25 pts | Hint economy prevents hints becoming free answers |
| Timer | none | Recall practice; speed bonus in scoring already rewards fast correct answers |

### G.2 Risks

| Risk | Mitigation |
|---|---|
| Duplicating distractor logic → divergence bugs | Export/reuse `decks.ts` internals; do not copy |
| `submitGuessText` bypasses `answer` guards | Mirror guard conditions exactly; share a `canCommit(state)` helper if useful |
| Mastery effect double-counts on re-render | Existing `answersSeen` ref pattern already dedupes — extend it, don't replace |
| `clearRoundFields` wipes `guessConfig` mid-flow | Explicitly preserve `guessConfig` (listed in edge case 14) |
| Meaning aliases become a data-maintenance burden | Keep map tiny; segment matching covers 95% of cases; revisit only if QA shows unfair rejections |
| Mixed session `deckId` confusion in UI (TopBar/deck name) | `guessConfig.deckId` drives labels; `state.deckId` keeps last real deck for deck-screen return navigation |

### G.3 Verification checklist

- [ ] `npm run lint` clean
- [ ] `npm run build` clean (static export — no server APIs used)
- [ ] Playwright spec passes on chromium at minimum
- [ ] 360 px viewport: setup → play → summary flow usable one-handed
- [ ] On-screen keyboard doesn't cover type input (visualViewport check)
- [ ] Old save (pre-`kanaMastery`) loads without errors; new fields persist across reload
- [ ] Weakest-first ordering observable (answer a card wrong → it appears early next session)
- [ ] Mixed session: kanji answer updates `kanjiMastery[char]`; kana answer updates `kanaMastery[hira-*]`/`seenCorrect` under correct script deck

---

## Appendix — file map (quick reference)

```
src/types.ts                  ← types, actions, state, save schema
src/game/guess.ts             ← NEW: pool/question/eval logic
src/game/mastery.ts           ← + kana mastery helpers
src/game/reducer.ts           ← + guess actions & guards
src/game/save.ts              ← + kanaMastery
src/data/decks.ts             ← export question-builder internals
src/components/GuessSetupScreen.tsx  ← NEW
src/components/GuessScreen.tsx       ← NEW
app/components/GameApp.tsx    ← wiring, mastery effect, shortcuts
src/components/LobbyScreen.tsx      ← entry card
app/globals.css               ← guess-* styles
tests/guess.spec.ts           ← NEW playwright spec
```
