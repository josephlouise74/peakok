import { getDeckEntries, kanjiAllReadings, kanjiPrimaryReading } from "./decks";
import { romajiVariants } from "../game/logic";
import type { DeckId, DeckEntry, KanaEntry, KanjiN5Entry, TypeRomajiEntry } from "../types";

export function isKanaEntry(entry: DeckEntry): entry is KanaEntry {
  return "accepted" in entry;
}

export function kanaTyperEntry(entry: KanaEntry): TypeRomajiEntry {
  return {
    // id is keyed on the glyph, not entry.id: katakana オ and ヲ share
    // romaji "o" and would collide on `kata-o` (answers are keyed by id).
    id: `${entry.script}:${entry.kana}`,
    glyph: entry.kana,
    accepted: entry.accepted,
    canonical: entry.romaji,
    speak: entry.kana,
  };
}

export function kanjiTyperEntry(entry: KanjiN5Entry): TypeRomajiEntry {
  // Accept every valid onyomi/kunyomi romaji plus typed variants
  // (kunrei/hepburn, long vowels, sokuon) — rejecting a correct reading
  // would feel unfair. The cell/prompt/reveal always shows the primary
  // reading (kunyomi[0] ?? onyomi[0]) as `canonical`.
  const accepted = [
    ...new Set(kanjiAllReadings(entry).flatMap((reading) => romajiVariants(reading))),
  ].filter((reading) => reading.length > 0);
  return {
    id: `kanji-${entry.character}`,
    glyph: entry.character,
    hint: entry.meaning,
    accepted,
    canonical: kanjiPrimaryReading(entry),
    speak: entry.example.word,
  };
}

/** Build the "Type the Romaji" pool for a deck. Kana decks respect the
 *  dakuten toggle via getDeckEntries (46 basics or 107 quiz entries);
 *  kanji-n5 always uses the full N5 set. Entries with no accepted reading
 *  are dropped so every row is answerable. */
export function buildTyperPool(deckId: DeckId, includeDakuten: boolean): TypeRomajiEntry[] {
  const entries = getDeckEntries(deckId, includeDakuten);
  const pool =
    deckId === "kanji-n5"
      ? (entries as readonly KanjiN5Entry[]).map(kanjiTyperEntry)
      : entries.filter(isKanaEntry).map(kanaTyperEntry);
  return pool.filter((entry) => entry.accepted.length > 0);
}
