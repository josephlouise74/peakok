# Mobile Gameplay UX Review — Type Romaji, Datasets, Config

Phase 0 investigation for the production-auth / mobile-gameplay / game-config
overhaul. Findings verified against the code, not prior reports.

## 1. Type Romaji architecture

- `src/components/TypeRomajiScreen.tsx` owns a **separate `typerReducer`**
  (idle → playing → paused → ended) — independent of `appReducer` in
  `src/game/reducer.ts`. State: `pool`, shuffled `order`, `answers`
  (keyed by entry id), `currentIndex`, `secondsLeft`/`totalSeconds`,
  `endReason`.
- Pool: `buildTyperPool(deckId, includeDakuten)` in `src/data/typer.ts` →
  `getDeckEntries` → per-script entry arrays → `TypeRomajiEntry`
  (`id = "<script>:<kana>"`, `glyph`, `accepted[]`, `canonical`, `hint`,
  `speak`). Kana ids are glyph-keyed (collision-safe); kanji ids are
  `kanji-<character>`.
- Input: single `<input id="typer-romaji-input">`; `handleInputChange`
  auto-advances on `isAcceptedRomajiAnswer` (exact match against the
  precomputed `accepted` variant list — no fuzzy matching). Prev/next
  buttons jump between unanswered rows via `nextUnansweredIndex`.
- Timer: one `setInterval` ticking `secondsLeft` only while `playing`.
- Keyboard: `window.visualViewport` resize/scroll listener computes
  `keyboardInset` and adds it as `paddingBottom` on `<main>`; a
  `keyboardCompact` flag swaps Give Up to an icon and shrinks the bar.
- History: session instrumentation records completed/timed-out/gave-up/
  abandoned attempts via `onSession` → `buildTyperSession`.

## 2. Current layout problems (matches iPhone screenshot)

- The active glyph appears only as a small `2rem` prompt inside the
  sticky `.typer-bar`; score/pause/timer/Give Up compete for the same bar.
- `.typer-table-wrap` renders **every pool entry** (46–120+ rows in 2–4
  columns) inline at all times — it is the dominant element on mobile and
  pushes the input to the bottom edge / under the keyboard.
- The sticky bar is `position: sticky; top` — when the keyboard opens the
  input stays pinned to the top while the thumb zone is at the bottom.
- `.typer-learn` chart is a second, idle-only reference grid duplicating
  table content.

## 3. Dataset / character conflicts (real defects found)

`KanaEntry.id` is derived as `` `${script}-${romaji.split(" ")[0]}` ``.
Romaji is **not unique per glyph**, so ids collide:

| Script | Glyphs | Colliding id |
| --- | --- | --- |
| hiragana | じ / ぢ | `hira-ji` |
| hiragana | ず / づ | `hira-zu` |
| katakana | ジ / ヂ | `kata-ji` |
| katakana | ズ / ヅ | `kata-zu` |
| katakana | オ / ヲ | `kata-o` (ヲ romaji is "o") |

Impact: `kanaQuestion` uses `entry.id` as `itemId`; `kanaMastery`,
`seenCorrect`, and survival "weak" pools key on it. Today answering じ
marks ぢ seen/mastered, distractor exclusion drops both, and mastery is
conflated. `buildTyperPool` is unaffected (it re-keys on
`script:glyph`), which is why the typer itself looks correct.

Fix: keep `script-romaji` for the first spec occurrence (preserves all
existing save keys) and suffix later duplicates with the kana
(`hira-ji-ぢ`, `kata-o-ヲ`, …). Deterministic, no migration needed.

Romaji validation (`romajiVariants` + `isAcceptedRomajiAnswer`) is
already sound: kunrei/hepburn swaps, long vowels, sokuon, explicit
`accepted` lists per entry; kana vs katakana identity is preserved by
glyph-keyed typer ids. No Unicode normalization is applied to identity.

## 4. Configuration screens

- `SurvivalSetupScreen` already implements pool / ramp / question type /
  lives (1·3·5) / choices (4·6) / timer (off·10s·5s) via `.segmented`
  controls dispatching `updateSurvivalPref`; `startSurvival` reads
  `state.survivalPrefs` — single source of truth in `appReducer`.
- Deck-level Dakuten toggle lives in `DeckScreen` (`setDakuten`) and
  feeds `getDeckEntries` everywhere — consistent.
- Gap: no run-summary preview and the Start button is a plain flow item;
  long option groups scroll on small phones.

## 5. Auth redirect findings

- `signInWithGoogle` / `signInWithEmailOtp` build redirect URLs from
  `window.location.origin` — correct on the canonical domain but not
  centralized; preview deployments and any future domain drift produce
  non-canonical callbacks. No `NEXT_PUBLIC_SITE_URL` exists yet.
- `/auth/callback` polls `getSession()` (bounded 10 s) — the PKCE race
  fix from the previous session is in place; keep it.
- Supabase dashboard still needs: Site URL
  `https://pekok-nihongo.vercel.app`, redirect allowlist
  `https://pekok-nihongo.vercel.app/auth/callback`. Google Cloud OAuth
  redirect URI stays the Supabase `…supabase.co/auth/v1/callback`.

## 6. Buttons / color audit

- Semantic classes exist: `.btn-primary`, `.btn-secondary`,
  `.icon-button`, `.segmented__btn.is-active`, `.typer-give-up`
  (danger outline). Tokens: `--accent`, `--danger`, `--surface*`,
  `--border`, `--muted`, `--quiz-highlight`, `--success`.
- Hardcoded hex leaks: `.typer-kana` (`#262626`/`#f5f5f4`),
  `.typer-hint`/`is-answered .typer-kana` (`#b8b0a8`),
  `.typer-row.is-current .typer-answer` (`#1c1917`) — replace with
  `color-mix`/token equivalents.

## 7. Plan

1. `src/game/siteUrl.ts`: `getSiteUrl()` (NEXT_PUBLIC_SITE_URL →
   `window.location.origin` fallback, trailing-slash normalized) +
   `authCallbackUrl()`; use in both sign-in helpers.
2. Unique kana ids (suffix colliding duplicates with kana).
3. Type Romaji: large centered centerpiece glyph; slim HUD row
   (score · pause · timer · give up · Character Table); sticky-bottom
   input bar above the keyboard; full answer grid moves into a Base UI
   `Dialog` (bottom-sheet on mobile, centered on desktop); auto-open on
   end to preserve the reveal behavior; Escape guarded while open.
4. Survival setup: add live run-summary card + sticky Start; light CSS.
5. Replace hardcoded hex with tokens; verify focus/hover/disabled.
6. Tests: new `src/data/decks.test.ts` (id uniqueness, script purity,
   dakuten counts, typer pool integrity) + E2E coverage for the table
   dialog; full `verify` + Chromium suite.

## 8. Risks

- Row-click navigation moves inside a modal — keep rows selectable and
  close the dialog on select so mechanics are unchanged.
- iOS keyboard behavior can't be fully verified in Chromium — manual
  device checklist required (documented in final report).
- Save-data compatibility: id suffixing only affects the 5 colliding
  pairs; their previously shared key now deterministically belongs to
  the first glyph.
