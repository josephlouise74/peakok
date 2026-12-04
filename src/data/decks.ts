import { HIRAGANA_ENTRIES } from "./hiragana";
import { KATAKANA_ENTRIES } from "./katakana";
import { KANJI_N5 } from "./kanjiN5";
import { shuffle } from "../game/logic";
import type {
  Deck,
  DeckId,
  DeckEntry,
  KanaEntry,
  KanjiChallenge,
  KanjiN5Entry,
  QuizQuestion,
} from "../types";

export const KANA_SPEEDRUN_COUNT = 20;
export const KANJI_SPEEDRUN_COUNT = 10;
export const SPEEDRUN_QUESTION_COUNT: Record<DeckId, number> = {
  hiragana: KANA_SPEEDRUN_COUNT,
  katakana: KANA_SPEEDRUN_COUNT,
  "kanji-n5": KANJI_SPEEDRUN_COUNT,
};
export const SURVIVAL_TARGET_CORRECT = 15;
export const SURVIVAL_MAX_LIVES = 3;

export const DECKS: readonly Deck[] = [
  {
    id: "hiragana",
    name: "Hiragana",
    nativeName: "ひらがな",
    count: 71,
    quizCount: 71,
    colorToken: "--deck-hiragana",
    modes: ["study", "speedrun", "survival", "typeRomaji"],
    hasDakutenToggle: true,
    hasChallengeChoice: false,
  },
  {
    id: "katakana",
    name: "Katakana",
    nativeName: "カタカナ",
    count: 72,
    quizCount: 71,
    colorToken: "--deck-katakana",
    modes: ["study", "speedrun", "survival", "typeRomaji"],
    hasDakutenToggle: true,
    hasChallengeChoice: false,
  },
  {
    id: "kanji-n5",
    name: "Kanji N5",
    nativeName: "漢字 N5",
    count: KANJI_N5.length,
    quizCount: KANJI_N5.length,
    colorToken: "--deck-kanji",
    modes: ["study", "speedrun", "survival", "typeRomaji"],
    hasDakutenToggle: false,
    hasChallengeChoice: true,
  },
];

export function getDeck(deckId: DeckId): Deck {
  const deck = DECKS.find((entry) => entry.id === deckId);
  if (!deck) throw new Error(`Unknown deck: ${deckId}`);
  return deck;
}

/** Study entries for a deck. Kana decks filter to quiz-eligible entries;
 *  includeDakuten=false keeps only the 46 basic gojuon. */
export function getDeckEntries(deckId: DeckId, includeDakuten: boolean): readonly DeckEntry[] {
  switch (deckId) {
    case "hiragana":
      return includeDakuten
        ? HIRAGANA_ENTRIES.filter((entry) => entry.quiz)
        : HIRAGANA_ENTRIES.filter((entry) => entry.type === "basic");
    case "katakana":
      return includeDakuten
        ? KATAKANA_ENTRIES.filter((entry) => entry.quiz)
        : KATAKANA_ENTRIES.filter((entry) => entry.type === "basic");
    case "kanji-n5":
      return KANJI_N5;
  }
}

export function getBasicCount(deckId: DeckId): number {
  if (deckId === "kanji-n5") return KANJI_N5.length;
  return getDeckEntries(deckId, false).length;
}

function isKanaEntry(entry: DeckEntry): entry is KanaEntry {
  return "kana" in entry;
}

function kanaQuestion(entry: KanaEntry, pool: readonly KanaEntry[]): QuizQuestion {
  const others = pool.filter((candidate) => candidate.id !== entry.id);
  // prefer distractors from the same gojuon row, then same script type, then any
  const sameRow = new Set(others.filter((c) => c.row === entry.row).map((c) => c.id));
  const sameType = new Set(others.filter((c) => c.type === entry.type).map((c) => c.id));
  const tier = (c: KanaEntry) => (sameRow.has(c.id) ? 0 : sameType.has(c.id) ? 1 : 2);
  const distractors = shuffle(others)
    .sort((a, b) => tier(a) - tier(b))
    .filter((c, index, arr) => arr.findIndex((x) => x.romaji === c.romaji) === index)
    .slice(0, 3);
  const options = shuffle([entry.romaji, ...distractors.map((c) => c.romaji)]);
  return {
    itemId: entry.id,
    prompt: entry.kana,
    speak: entry.kana,
    options,
    answerIndex: options.indexOf(entry.romaji),
    answerLabel: entry.romaji,
    itemLabel: entry.kana,
  };
}

export function kanjiAllReadings(entry: KanjiN5Entry): string[] {
  return [...entry.onyomi, ...entry.kunyomi].map((reading) => reading.romaji);
}

/** Primary reading used as the correct answer for the Reading challenge:
 *  prefer the first kunyomi (most N5 words use kun readings), else onyomi. */
export function kanjiPrimaryReading(entry: KanjiN5Entry): string {
  return (entry.kunyomi[0] ?? entry.onyomi[0])?.romaji ?? "";
}

function uniqueOptions(correct: string, candidates: readonly string[], limit = 3): string[] {
  const seen = new Set([correct]);
  const picked: string[] = [];
  for (const candidate of candidates) {
    if (picked.length >= limit) break;
    if (!seen.has(candidate)) {
      seen.add(candidate);
      picked.push(candidate);
    }
  }
  return picked;
}

function readingCandidateTier(candidate: { sameCategory: boolean; compact: boolean }): number {
  return (candidate.sameCategory ? 0 : 2) + (candidate.compact ? 0 : 1);
}

function kanjiMeaningQuestion(entry: KanjiN5Entry, pool: readonly KanjiN5Entry[]): QuizQuestion {
  const correct = entry.meaning;
  const sameCategory = shuffle(
    pool
      .filter((c) => c.character !== entry.character && c.category === entry.category)
      .map((c) => c.meaning),
  );
  const others = shuffle(
    pool
      .filter((c) => c.character !== entry.character && c.category !== entry.category)
      .map((c) => c.meaning),
  );
  const distractors = uniqueOptions(correct, [...sameCategory, ...others]);
  const options = shuffle([correct, ...distractors]);
  return {
    itemId: entry.character,
    prompt: entry.character,
    promptHint: `${entry.example.word} (${entry.example.reading})`,
    speak: entry.example.word,
    options,
    answerIndex: options.indexOf(correct),
    answerLabel: correct,
    itemLabel: entry.character,
  };
}

function kanjiReadingQuestion(entry: KanjiN5Entry, pool: readonly KanjiN5Entry[]): QuizQuestion {
  const correct = kanjiPrimaryReading(entry);
  const ownReadings = new Set(kanjiAllReadings(entry));
  const candidates = pool
    .filter((c) => c.character !== entry.character)
    .flatMap((c) =>
      [...c.onyomi, ...c.kunyomi].map((reading) => ({
        value: reading.romaji,
        sameCategory: c.category === entry.category,
        compact: reading.kana.length <= 3,
      })),
    )
    .filter((candidate) => candidate.value !== correct && !ownReadings.has(candidate.value));
  const distractors = uniqueOptions(
    correct,
    shuffle(candidates)
      .sort((a, b) => readingCandidateTier(a) - readingCandidateTier(b))
      .map((candidate) => candidate.value),
  );
  const options = shuffle([correct, ...distractors]);
  return {
    itemId: entry.character,
    prompt: entry.character,
    promptHint: entry.meaning,
    speak: entry.example.word,
    options,
    answerIndex: options.indexOf(correct),
    answerLabel: correct,
    itemLabel: entry.character,
  };
}

/**
 * Build the question list for a round.
 * - speedrun: fixed-size sample (20 kana / 10 kanji)
 * - survival: the full eligible pool, shuffled (round ends at 15 correct or 0 lives)
 */
export function buildQuestions(
  deckId: DeckId,
  mode: "speedrun" | "survival",
  challenge: KanjiChallenge | null,
  includeDakuten: boolean,
  random: () => number = Math.random,
): QuizQuestion[] {
  const entries = getDeckEntries(deckId, includeDakuten);
  const effectiveChallenge: KanjiChallenge =
    deckId === "kanji-n5" ? challenge ?? "meaning" : "meaning";

  if (deckId !== "kanji-n5") {
    const kanaPool = entries.filter(isKanaEntry);
    const shuffled = shuffle(kanaPool, random);
    const count = mode === "speedrun" ? SPEEDRUN_QUESTION_COUNT[deckId] : shuffled.length;
    return shuffled.slice(0, count).map((entry) => kanaQuestion(entry, kanaPool));
  }

  const kanjiPool = entries as readonly KanjiN5Entry[];
  const shuffled = shuffle(kanjiPool, random);
  const count = mode === "speedrun" ? SPEEDRUN_QUESTION_COUNT[deckId] : shuffled.length;
  const selected = shuffled.slice(0, count);
  return selected.map((entry) =>
    effectiveChallenge === "reading"
      ? kanjiReadingQuestion(entry, kanjiPool)
      : kanjiMeaningQuestion(entry, kanjiPool),
  );
}
