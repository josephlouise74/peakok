# PEAKOK Game Mode Inventory

- **Purpose:** Verified inventory of every real playable game/experience in PEAKOK, discovered from source code (not assumed).
- **Status:** VERIFIED (source-code audit, 2026-12-14)
- **Scope:** Discovery only. No gameplay behavior is proposed for change here.
- **Source-of-truth files:** `src/types.ts`, `src/game/reducer.ts`, `src/game/logic.ts`, `src/game/scoring.ts`, `src/game/flashcards.ts`, `src/game/mastery.ts`, `src/game/learnQueue.ts`, `src/game/save.ts`, `src/game/feedback.ts`, `src/data/decks.ts`, `src/data/packs.ts`, `src/data/typer.ts`, `src/data/customSets.ts`, `src/components/*`, `app/components/GameApp.tsx`, `app/page.tsx`, `tests/*.spec.ts`.
- **Related documents:** `PEAKOK_GAME_HISTORY_SPECIFICATION.md`, `PEAKOK_LEARNING_DASHBOARD_UX_SPEC.md`, `PEAKOK_IMPLEMENTATION_ROADMAP.md`

---

## 0. Application shape (critical context)

PEAKOK is a **single-route, single-page application**. `app/page.tsx` renders `GameApp`, a client component that owns one `appReducer` state machine. "Navigation" is not URL routing — it is the `screen` field of `AppState` (`src/types.ts` lines 7–9):

```
lobby | deck | study | quiz | survival | typer | summary | packs | learn |
survivalSetup | customSet | flashcardSetup | flashcards
```

Other real routes (verified in `out/` build output): `/learn/hiragana`, `/learn/katakana`, `/learn/kanji-n5` (static reference charts, not games) and `/supabase-demo` (Supabase smoke test). There is **no React Router, no per-game URL, and no per-round URL**.

Implication for history: a "game session" is **not** a route — it is one `freshRound` → `finishRound` lifecycle inside the reducer (or one local reducer session for Type the Romaji). Any history feature must key off round/session objects, not URLs.

### Decks (learning categories, NOT games)

`src/data/decks.ts` `DECKS` — four decks, each a content collection:

| DeckId | Name | Entries | Modes offered (`Deck.modes`) | Notes |
|---|---|---|---|---|
| `hiragana` | Hiragana ひらがな | 71 quiz-eligible | study, speedrun, survival, typeRomaji | dakuten toggle (46 basic vs 71) |
| `katakana` | Katakana カタカナ | 71 quiz-eligible (72 total) | study, speedrun, survival, typeRomaji | dakuten toggle |
| `kanji-n5` | Kanji N5 漢字 N5 | all `KANJI_N5` | study, speedrun, survival, typeRomaji | + Kanji Packs, Custom Set, listening challenge |
| `vocab-opposites` | Opposite Words 反意語 | 34 words | study, speedrun, survival | antonym pairs; NO typeRomaji |

Flashcards additionally offer a synthetic **`mixed`** deck spanning all four decks (`FlashcardDeckId = DeckId | "mixed"`).

### Round lifecycle (shared by quiz/survival/flashcards)

`freshRound` (`src/game/reducer.ts:166`) → questions built by `buildQuestions` (`src/data/decks.ts:408`) or `buildFlashcardQuestions` (`src/game/flashcards.ts:471`) → per-question `answer` / `submitRecallText` / `gradeFlashcard` / `timeout` → `commitAnswerState` (`reducer.ts:363`) → `advance` → `finishRound` (`reducer.ts:234`) → `screen: "summary"`, `roundEnded: true`.

Every committed answer produces an `AnswerRecord` (`src/types.ts:260`):

```ts
{ itemId, itemLabel, chosen, correct, isCorrect, responseMs, kind?, originDeckId? }
```

`state.answers` accumulates all records; `state.mistakes` accumulates only incorrect ones. **This is the richest existing data source for history** — it is currently discarded when the round ends (`clearRoundFields`, `reducer.ts:240`).

---

## 1. Verified game inventory

### 1.1 Speedrun quiz (multiple-choice)

| Field | Finding |
|---|---|
| Game ID | `mode: "speedrun"` (+ `roundConfig` variants below) |
| Actual name | "Speedrun" (DeckScreen mode card) |
| Route | `/` → lobby → deck → `screen: "quiz"` |
| Game type | Fixed-count multiple-choice quiz, weakest-first ordering |
| Learning category | Any of the 4 decks |
| Objective | Answer a fixed set of questions; score = speed + accuracy |
| Gameplay flow | DeckScreen → choose Speedrun → `chooseMode` → `freshRound` → `quiz` screen → `summary` |
| Question structure | `SPEEDRUN_QUESTION_COUNT`: hiragana 20, katakana 20, kanji-n5 10, vocab-opposites 20 (`decks.ts:21-28`). MC options 4 (default) or 6 via `roundConfig.choiceCount` |
| Answer types | Tap/click option or keys 1–6 (`GameScreen`, `GameApp` keydown) |
| Correct handling | `commitAnswerState`: +`pointsFor("speedrun")` = 100 + speed bonus decaying to 0 at 8 s (max 150); combo +1 |
| Incorrect handling | No points, combo reset to 0, record appended to `mistakes`; no lives lost (speedrun has no lives) |
| Scoring | `speedrunPoints(responseMs)` in `scoring.ts` — 100 base + ≤50 speed bonus |
| Lives/failures | None — round always runs to pool exhaustion of the dealt questions |
| Rounds/levels | Single round of N questions; "Play again" = `restartRound` → new `freshRound` |
| Completion criteria | `currentIndex >= questions.length - 1` after commit → `finishRound` |
| Abandonment | `exitToLobby` / Esc → `clearRoundFields` wipes answers/mistakes; **nothing is persisted** — abandoned rounds leave zero trace |
| Existing persistence | On summary: `bests["deckId:speedrun(:challenge)"] = {score, timeMs}` and `stats[key] = {played+1, correct+correctCount, bestCombo}` (`GameApp.tsx:249-292`). Per-answer detail: NOT persisted |
| Missing history data | Session id, timestamps, per-question answers, mistakes detail, pool/config used, deck mastery deltas |
| Useful future statistics | Accuracy trend, avg response time, per-item miss counts, score progression |

**Variants that reuse the same engine** (all produce `mode: "speedrun"` rounds with a `roundConfig`):

| Variant | Trigger | `roundConfig` highlights |
|---|---|---|
| Deck speedrun | `chooseMode speedrun` | `poolIds: null`, 4 choices, no timer |
| Pack quiz (kanji) | `startPackQuiz` from PackScreen | `poolIds` = pack/all-unlocked kanji, `questionKind` meaning/reading/mixed |
| Custom-set quiz (kanji) | `startCustomSetQuiz` | `poolIds` = customSelection, `targetCount` cycling, `customSet: true` |
| Weak round | `startWeakRound` | `poolIds` = weak ids (kanji/kana/vocab aware) |
| Listening quiz | `challenge: "listening"` on kanji deck | audio-only prompt (`listen: true`), `listenKind` meaning/reading |

These variants MUST be distinguishable in history — the `roundConfig` snapshot is the discriminator (`poolIds`, `questionKind`, `choiceCount`, `customSet` flag, pack context is **not** currently recorded — see gaps).

### 1.2 Survival

| Field | Finding |
|---|---|
| Game ID | `mode: "survival"`, `screen: "survival"` |
| Actual name | "Survival" |
| Route | `/` → deck → `survivalSetup` → `survival` → `summary` |
| Game type | Endless-ish MC quiz with lives, combo scoring, optional ramp + per-question timer |
| Learning category | Any of the 4 decks |
| Objective | Reach 15 correct (`SURVIVAL_TARGET_CORRECT`) before hearts run out |
| Gameplay flow | DeckScreen → Survival → `openSurvivalSetup` → configure → `startSurvival` → `freshRound` → `survival` → `summary` |
| Question structure | Full eligible pool dealt up-front (`buildQuestions` survival branch = whole pool, weakest-first). MC 4 or 6 options |
| Answer types | Same MC input as speedrun |
| Correct handling | `pointsFor("survival", combo)` = 100 × min(3, 1 + 0.1×combo); combo+1; counts toward 15-correct target |
| Incorrect handling | combo reset, `lives - 1`; with timer on, `timeout` also = wrong + life lost (`chosen: "Time's up!"`) |
| Scoring | Combo multiplier capped ×3 (`scoring.ts`) |
| Lives/failures | `lives` from prefs (1/3/5, default 3); round ends at `lives <= 0` OR `correctCount >= 15` OR pool exhausted |
| Rounds/levels | Single run; ramp mode deals +5 questions every 10 correct starting from 10 (`RAMP_DEFAULT`, `reducer.ts:55`) |
| Completion criteria | Any of the three end conditions above → `finishRound` |
| Abandonment | Same as speedrun — `exitToLobby` wipes everything, nothing persisted |
| Existing persistence | Same `bests`/`stats` path with key `deckId:survival(:challenge)`; `survivalPrefs` persisted in save |
| Missing history data | Lives remaining, correct-count progress, ramp state, timer expiries vs wrong picks (both land in `mistakes` but `chosen` distinguishes them), end reason (survived / out of hearts / pool exhausted) |
| Useful future statistics | Survival streaks, avg combo, time-to-15, per-pool performance |

**Config surface** (`SurvivalPrefs`, `types.ts:69`): `pool` (currentPack/allUnlocked/custom-range/weak/mySet — kanji-only options filtered per deck), `ramp`, `questionType` (kanji meaning/reading/mixed), `lives` 1|3|5, `choices` 4|6, `timer` off|10s|5s. All persisted in `save.survivalPrefs`. Pool resolution in `survivalConfig` (`reducer.ts:295`) + `resolveSurvivalPool` (`packs.ts:180`).

### 1.3 Type the Romaji (typer)

| Field | Finding |
|---|---|
| Game ID | `mode: "typeRomaji"`, `screen: "typer"` |
| Actual name | "Type the Romaji" / "Type Romaji" |
| Route | `/` → deck (or pack screen) → `typer` |
| Game type | Timed grid: type the correct romaji for each glyph; self-contained local reducer |
| Learning category | hiragana, katakana, kanji-n5 (**NOT vocab-opposites** — absent from its `modes`) |
| Objective | Answer as many grid entries as possible before the per-deck countdown ends |
| Gameplay flow | DeckScreen → Type the Romaji → `chooseMode typeRomaji` → `TypeRomajiScreen` local `typerReducer` → end banner |
| Question structure | `buildTyperPool(deckId, includeDakuten)` → `TypeRomajiEntry[]` shuffled once; navigated via prev/next-unanswered or direct cell select |
| Answer types | Free-text romaji input; `isAcceptedRomajiAnswer` checks `entry.accepted` (kunrei/hepburn variants, long vowels, sokuon — `logic.ts:92-134`) |
| Correct handling | `answers[entry.id] = entry.canonical`; score = count of answers; auto-advance to next unanswered |
| Incorrect handling | **Wrong submissions are silently rejected** — input stays until it matches an accepted variant. There is no "wrong answer" event; only *unanswered-at-timeout* entries exist |
| Scoring | `scoreForAnswers` = number answered; no points formula |
| Lives/failures | Countdown per deck: hiragana 180 s, katakana 180 s, kanji-n5 360 s, vocab n/a (`TYPE_ROMAJI_SECONDS_BY_DECK`) |
| Rounds/levels | One timed attempt; "R" restarts; pause supported |
| Completion criteria | All answered (`completed`), timer hits 0 (`timedOut`), or Give Up (`gaveUp`) → `endReason` |
| Abandonment | Esc → deck screen; in-memory state lost |
| Existing persistence | **NONE.** DECISIONS.md line 7: "Best score/time for Type the Romaji is not persisted (user choice)". `state.answers`/`bests`/`stats` are untouched — the typer never enters the round pipeline |
| Missing history data | Everything: score, time used, end reason, which entries were answered/missed, per-entry attempt data |
| Useful future statistics | Entries-per-minute, deck coverage over time, hardest glyphs (needs new instrumentation) |

**History caveat:** because wrong keystrokes are rejected rather than recorded, the typer can only ever produce *completion* data (answered vs unanswered), not mistake records, unless instrumentation is added.

### 1.4 Flashcards

| Field | Finding |
|---|---|
| Game ID | `mode: "flashcards"`, `screen: "flashcards"` (setup at `flashcardSetup`) |
| Actual name | "Flashcards" |
| Route | `/` → lobby card OR deck card → `flashcardSetup` → `flashcards` → `summary` |
| Game type | Self-graded flashcard session OR type-to-check recall challenge |
| Learning category | Any deck or `mixed` (all four decks combined) |
| Objective | Review cards; "Got it"/"Again" self-grade, or type the answer |
| Gameplay flow | `openFlashcardSetup` → configure → `startFlashcards` → `resolveFlashcardPool` + `buildFlashcardQuestions` → `flashcards` screen → `summary` |
| Question structure | `FlashcardConfig`: `deckId` (4 decks or mixed), `poolFilter` (all/unmastered/weak/custom — custom is kanji-only), `customSetId`, `questionKind` (meaning/reading/mixed, kanji only), `challengeMode` (flip/type), `sessionSize` (10/20/all), `autoSpeak`. `orderRecallPool` sorts weakest-first by mastery level, cycles small pools to `customSetTargetCount` |
| Answer types | Flip mode: tap/Space to flip, swipe or ←/→ to grade Got it/Again. Type mode: free-text input checked by `checkRecallText` against `freeTextAccepted` (normalized romaji variants, meaning segments ≥3 chars, `MEANING_ALIASES`) |
| Correct handling | `gradeFlashcard(correct)` or `submitRecallText` → `commitAnswerState`; scoring uses `pointsFor("speedrun", …)` because `roundMode` falls through to speedrun for non-survival modes (`reducer.ts:371`) |
| Incorrect handling | Self-grade "Again" or failed type check → `mistakes` append; "Again" cards are NOT re-queued within the round (the againCount badge counts unique Again cards; LearnScreen re-queues but FlashcardScreen does not) |
| Scoring | Effectively speedrun scoring (100 + speed bonus) — verify intended; combo tracked but flashcards have no survival multiplier |
| Lives/failures | None |
| Rounds/levels | `sessionSize` caps dealt cards (10/20/all with cycling); round ends at last card |
| Completion criteria | `currentIndex >= questions.length - 1` → summary |
| Abandonment | `exitToLobby` (Esc) or back → wipes round, nothing persisted |
| Existing persistence | `bests`/`stats` keyed `deckId:flashcards` or `mixed:flashcards` (`GameApp.tsx:264-266`); per-card `originDeckId` drives per-deck mastery |
| Missing history data | Full `FlashcardConfig` snapshot, per-card grades/typed answers, flip vs type mode, pool filter used |
| Useful future statistics | Retention rate (Got-it ratio), per-deck review coverage, type-mode accuracy by kind (meaning vs reading via `recallTextKind`) |

### 1.5 Study mode (NOT a scored game)

| Field | Finding |
|---|---|
| Game ID | `mode: "study"`, `screen: "study"` |
| Actual name | "Study" |
| Route | deck → Study |
| Game type | Browse/grid of entries with detail panel; category/row filters; optional `studyIds` subset ("missed items" review via `openMissedStudy`) |
| Scoring/persistence | None — self-paced browsing; tapping a card plays audio. `openMissedStudy` carries round `mistakes` itemIds into the study filter |
| History relevance | Not a session; but it is the existing "review mistakes" surface — dashboard mistake-review should reuse `studyIds` mechanism where possible |

### 1.6 Learn session (kanji flashcard queue, NOT scored)

| Field | Finding |
|---|---|
| Game ID | `screen: "learn"`, `mode: null` (no GameMode) |
| Actual name | "Learn" (pack/custom-set flow) |
| Route | packs screen or customSet → Learn |
| Game type | Sequential kanji card queue (`buildLearnQueue`): front = character, back = readings/meanings/example; "Again" re-queues card at end; arrow keys navigate |
| Completion | "Session complete — N cards reviewed" screen; optional "Play quiz" exits into pack quiz |
| Scoring/persistence | None. `learnPrefs` (sessionSize 15/30/50/all, order inOrder/shuffled) persisted; `learnSource`/`learnForceAll` transient |
| History relevance | Could count as a study session (cards reviewed) — low priority; document as optional |

### 1.7 Kanji Packs / Custom Set (containers, not games)

- `packs` screen: pack cards with mastery progress, 80% unlock rule (`PACK_UNLOCK_RATIO`), pack size 10/20/25. Actions launch Learn / pack quiz / Survival / Type Romaji.
- `customSet` screen: kanji picker; saved sets persist in `save.customSets`. Launches `startCustomLearn` or `startCustomSetQuiz`.
- Neither produces scored sessions of its own; they parameterize other modes.

---

## 2. Cross-cutting findings

### 2.1 What IS already recorded (localStorage `pekok-save-v1`)

`SaveData` (`types.ts:344`): `prefs` (theme/sound), `mastery` (% seenCorrect per deck), `bests` (`{score,timeMs}` per `deckId:mode[:challenge]` key), `stats` (`{played,correct,bestCombo}` per same key), `seenCorrect` (item ids ever answered correctly), `kanjiMastery`/`kanaMastery`/`vocabMastery` (per-item Leitner-style levels + correct/wrong counts + lastSeen), `survivalPrefs`, `packSize`, `customSets`, `customSelection`, `learnPrefs`.

Written via `writeSave` on every save-blob change (`GameApp.tsx:129`); sanitized on load by `mergeSave` (`save.ts:40`).

### 2.2 What is NOT recorded anywhere

- Individual sessions (no session id, no timestamps beyond `lastSeen` on mastery records).
- Per-question answers after the summary screen disappears (in-memory only).
- Type the Romaji results entirely.
- Learn-session completions.
- Abandoned rounds (by design nothing survives `clearRoundFields`).
- Which pack/custom-set/weak-pool configuration produced a quiz round (partially recoverable from `roundConfig` but `selectedPack` index and pool *name* are not stored).
- Guest identity — there is no user concept at all today.

### 2.3 Supabase surface today

- `utils/supabase/client.ts` — `createBrowserClient` from `@supabase/ssr` with `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- Only consumer: `/supabase-demo` reading a public `todos` table. **No auth, no user tables, no game data in Supabase.**
- `supabase/config.toml` exists (CLI config, `project_id = "peakok"`) but no `supabase/migrations/` directory — the only table (`todos`) was created out-of-band.
- Project `wreywwcwmdqnyisnqnos` verified `ACTIVE_HEALTHY` via Supabase MCP on 2026-12-14 (Postgres 17.12, ap-southeast-1).

### 2.4 Test coverage relevant to history

- Vitest: `src/game/*.test.ts` — reducer, save (localStorage mock), mastery, scoring, flashcards, learnQueue, logic. 117 tests at last report.
- Playwright: only `tests/flashcards.spec.ts` (167 lines) and `tests/vocab-opposites.spec.ts` (292 lines) exist in the tree — the "105 E2E tests" figure from `ECOSYSTEM_SETUP_REPORT.md` refers to test *cases across 5 projects* within these files plus any since removed; current suite is thinner than reported. Verify with `npm run test:e2e` before relying on counts.

---

## 3. UNKNOWN / NOT FOUND items

| Item | Status |
|---|---|
| Per-game URLs / deep links | NOT FOUND — single-route app |
| Any existing history/progress screen | NOT FOUND — only in-summary "Missed" list + mastery % on deck cards |
| Survival end-reason enum | NOT FOUND as a field — must be derived (lives≤0 / correctCount≥15 / index exhausted) |
| Whether flashcard scoring intends speedrun points | UNKNOWN — code treats non-survival as speedrun; flag for product decision |
| Typer per-entry wrong attempts | NOT RECORDED — rejected input leaves no trace |
| `nodemailer` dependency purpose | UNKNOWN — present in `package.json`, no imports found in `src/`/`app/` (verify before assuming unused) |
