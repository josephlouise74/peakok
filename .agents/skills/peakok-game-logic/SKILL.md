---
name: peakok-game-logic
description: Conventions for PEAKOK's framework-free game engine in src/game/. Use when writing, modifying, or testing reducer actions, mastery, scoring, flashcards, learn queue, or save/load logic.
---

# PEAKOK game logic conventions

All files in `src/game/` are pure TypeScript — no React, no DOM (except `save.ts`, which guards `window`). Unit tests live beside them as `*.test.ts` (Vitest, node env). E2E specs in `tests/` cover UI flows only.

## State & actions

- Single `AppState` + `appReducer(state, action)` in `reducer.ts`. Actions are a discriminated union in `src/types.ts` (`AppAction`) — add new actions there, never ad-hoc.
- Most mutating actions take `now: number` (epoch ms) for deterministic tests. Pass `Date.now()` from UI.
- Guards return the **same state object** (`return state`) for invalid actions — tests rely on reference equality (`toBe`).
- `initialAppState()` builds lobby state from `defaultSave()`.

## Round lifecycle

`freshRound` builds `questions` via `buildQuestions` (quiz/survival) or `buildFlashcardQuestions` (flashcards), resets score/combo/lives, sets `questionShownAt`, `roundStartedAt`, `questionDeadline` (survival timer only).

Answer flow: `answer` (MC) / `submitRecallText` (type) / `gradeFlashcard` (self-grade) → `commitAnswerState` → `advance` → `finishRound` (screen `"summary"`). `committed` blocks double answers. Survival `timeout` only fires at/after `questionDeadline`.

Scoring: speedrun = 100 + speed bonus (decays to 0 at 8s); survival = 100 × combo multiplier (cap ×3). See `scoring.ts` — `pointsFor(mode, combo, responseMs)`.

## Mastery

- Per-item records: kana/vocab use `KanaItemMastery` (single level), kanji uses `KanjiItemMastery` with independent `meaning`/`reading` kinds.
- Correct → level +1 capped at `MASTERY_MAX_LEVEL` (4); wrong → drops to 1 if previously answered, else 0.
- `kanjiCombinedLevel` = min of both kinds; `MASTERED_LEVEL` = 3; `REVIEW_WINDOW_MS` = 7 days.
- `weak*Ids()` functions feed "weak" pools — keep them dataset-complete and deterministic (they take `now`).

## Flashcards

- Pool resolution (`resolveFlashcardPool`) → weakest-aware ordering (`orderRecallPool`) → card building (`buildFlashcardQuestions`).
- `poolFilter`: `all | unmastered | weak | custom`. Custom sets are kanji characters only — vocab contributes nothing to custom pools.
- `challengeMode`: `"flip"` = self-grade; `"type"` = `freeTextAccepted`/`freeTextReadingAccepted` sets evaluated by `checkRecallText`/`recallTextKind`.
- Answered text is normalized by `normalizeRecallText` (lowercase, non-alphanumeric → space).

## Learn queue

`buildLearnQueue(learnIds, prefs, random?)` — kanji-only, dataset order is canonical; `sessionSize` picks unique cards; accepts an injectable `random` for deterministic tests.

## Save/load

- Key: `pekok-save-v1` in `localStorage`. `loadSave()` merges over `defaultSave()` and sanitizes every field — never trust stored shapes; extend `mergeSave` when adding `SaveData` fields.
- `writeSave` is best-effort (swallows quota errors).

## Static-export constraints

No server code, no API routes. Supabase stays browser-client-only. New game features must remain React-free to stay unit-testable.

## Testing rules

- Deterministic: inject `random`/`now`; avoid `Date.now()`/`Math.random()` inside tested paths unless seeded.
- Assert behavior (state transitions, scores, pool membership), not implementation details or snapshots.
- After changing `src/game/`, run `npm run verify`; UI/gameplay changes also need `npm run test:e2e:build`.
