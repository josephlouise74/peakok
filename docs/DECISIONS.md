# Decisions log

- Baseline commit `1a4c92e` included all uncommitted redesign work (including `.playwright-mcp` artifacts and `.devin/config.local.json`) because the user chose "Everything"; later verification artifacts stay uncommitted.
- Type Romaji mode id is `typeRomaji`, screen id is `typer`; the mode card is gated by `Deck.modes`, so only the hiragana deck lists it.
- `chooseMode` routes `typeRomaji` straight to the `typer` screen without calling `buildQuestions`; the screen owns its order/answers/timer in a local reducer and never touches `AppState.questions`, so MC rounds, mastery, bests, and stats are unaffected.
- Esc on the typer screen returns to the deck screen (step-back, no confirm) and closes the learn chart first when it is open; R restarts only when the romaji input is not focused, so typing `r` is safe.
- Best score/time for Type the Romaji is not persisted (user choice); no `SaveData`/round-results changes were made.
- Kanji MC fix: meaning questions hint with example word + kana reading only; reading questions hint with the English meaning only; distractors are same-category first and always exactly 4 unique options (`readingCandidateTier` prefers same-category then compact readings with `kana.length <= 3`).
- Type Romaji uses the 46 `type === "basic"` hiragana entries, `entry.accepted` alternates (shi/si, chi/ti, etc.), a 180s countdown, and column-by-column fill of 12/12/12/10 (4 cols) or 23/23 (2 cols under 640px).
- Commits are split: baseline redesign, Part A kanji MC fix, Part B Type the Romaji mode.
- Typer pool adapter lives in new `src/data/typer.ts` (`buildTyperPool`) producing `TypeRomajiEntry`; `TypeRomajiEntry` itself lives in `src/types.ts` with the other shared types. decks.ts only gained `typeRomaji` in katakana/kanji-n5 `modes` and `export` on `kanjiAllReadings`/`kanjiPrimaryReading` (no logic change).
- `TypeRomajiScreen` receives `deckId` + `includeDakuten` props (not whole `state`); GameApp adds `key={deckId:includeDakuten}` so any pool-affecting change remounts the screen with a fresh local reducer — the pool is a mount-time snapshot.
- Kanji typer `accepted` = deduped normalized romaji of ALL onyomi+kunyomi readings; `canonical` = `kanjiPrimaryReading` (kunyomi[0] ?? onyomi[0]) is the only value shown in cells/reveal; `speak` is populated but has no UI (user choice: data only).
- Entries with zero accepted readings are filtered out of the pool so no row can soft-lock the round.
- Timer is per-deck via `TYPE_ROMAJI_SECONDS_BY_DECK` (kana 180s, kanji-n5 360s); `timeUsedSeconds(secondsLeft, totalSeconds)` takes the total as a param instead of reading a global.
- `isAcceptedKanaAnswer` renamed to `isAcceptedRomajiAnswer` with a structural `{ accepted }` param; `nextUnansweredIndex` is now generic over `{ id: string }`.
- DeckScreen typeRomaji card description is computed per deck: "Type romaji for N entries" using the live dakuten-aware pool size.
- Typer entry ids are keyed on the glyph (`${script}:${kana}` / `kanji-${character}`), not `KanaEntry.id`: katakana オ and ヲ share romaji "o" → duplicate `kata-o` ids would collide in the answers map and React keys (pre-existing quirk also affects quiz `itemId`, left untouched per data-freeze rule).
