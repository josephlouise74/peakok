# Decisions log

- Baseline commit `1a4c92e` included all uncommitted redesign work (including `.playwright-mcp` artifacts and `.devin/config.local.json`) because the user chose "Everything"; later verification artifacts stay uncommitted.
- Type Romaji mode id is `typeRomaji`, screen id is `typer`; the mode card is gated by `Deck.modes`, so only the hiragana deck lists it.
- `chooseMode` routes `typeRomaji` straight to the `typer` screen without calling `buildQuestions`; the screen owns its order/answers/timer in a local reducer and never touches `AppState.questions`, so MC rounds, mastery, bests, and stats are unaffected.
- Esc on the typer screen returns to the deck screen (step-back, no confirm) and closes the learn chart first when it is open; R restarts only when the romaji input is not focused, so typing `r` is safe.
- Best score/time for Type the Romaji is not persisted (user choice); no `SaveData`/round-results changes were made.
- Kanji MC fix: meaning questions hint with example word + kana reading only; reading questions hint with the English meaning only; distractors are same-category first and always exactly 4 unique options (`readingCandidateTier` prefers same-category then compact readings with `kana.length <= 3`).
- Type Romaji uses the 46 `type === "basic"` hiragana entries, `entry.accepted` alternates (shi/si, chi/ti, etc.), a 180s countdown, and column-by-column fill of 12/12/12/10 (4 cols) or 23/23 (2 cols under 640px).
- Commits are split: baseline redesign, Part A kanji MC fix, Part B Type the Romaji mode.
