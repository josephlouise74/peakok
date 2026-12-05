import { KANJI_N5, KANJI_CATEGORY_LABELS } from "../data/kanjiN5";
import {
  getDeckEntries,
  isVocabOppositeEntry,
  kanjiAllReadings,
  kanjiPrimaryReading,
} from "../data/decks";
import { customSetTargetCount, loadSetCharacters } from "../data/customSets";
import {
  getVocabOppositeById,
  VOCAB_OPPOSITES,
  VOCAB_OPPOSITE_CATEGORY_LABELS,
} from "../data/vocabOpposites";
import {
  getKanaMastery,
  isKanjiMastered,
  kanjiCombinedLevel,
  MASTERED_LEVEL,
  weakKanaIds,
  weakKanjiIds,
  weakVocabOppositeIds,
} from "./mastery";
import { romajiVariants, shuffle } from "./logic";
import type {
  CustomStudySet,
  DeckEntry,
  DeckId,
  FlashcardCardData,
  FlashcardConfig,
  FlashcardPoolFilter,
  FlashcardSessionSize,
  KanaEntry,
  KanaItemMastery,
  KanjiItemMastery,
  KanjiN5Entry,
  QuestionKind,
  QuizQuestion,
  VocabOppositeEntry,
} from "../types";

/** One resolved pool card: the deck it came from plus its entry. */
export interface FlashcardPoolEntry {
  deckId: DeckId;
  entry: DeckEntry;
}

/** Everything pool resolution and card building need from app state. */
export interface FlashcardContext {
  includeDakuten: boolean;
  kanjiMastery: Readonly<Record<string, KanjiItemMastery>>;
  kanaMastery: Readonly<Record<string, KanaItemMastery>>;
  vocabMastery: Readonly<Record<string, KanaItemMastery>>;
  seenCorrect: Readonly<Record<DeckId, readonly string[]>>;
  customSets: readonly CustomStudySet[];
  customSelection: readonly string[];
  now?: number;
}

const FLASHCARD_DECKS: readonly DeckId[] = [
  "hiragana",
  "katakana",
  "kanji-n5",
  "vocab-opposites",
];

function isKanaEntry(entry: DeckEntry): entry is KanaEntry {
  return "accepted" in entry;
}

function isKanjiEntry(entry: DeckEntry): entry is KanjiN5Entry {
  return "character" in entry;
}

function poolEntryLevel(entry: FlashcardPoolEntry, ctx: FlashcardContext): number {
  if (entry.deckId === "kanji-n5" && isKanjiEntry(entry.entry)) {
    return kanjiCombinedLevel(ctx.kanjiMastery[(entry.entry as KanjiN5Entry).character]);
  }
  if (entry.deckId === "vocab-opposites" && isVocabOppositeEntry(entry.entry)) {
    return getKanaMastery(ctx.vocabMastery, entry.entry.id).level;
  }
  if (isKanaEntry(entry.entry)) {
    return getKanaMastery(ctx.kanaMastery, entry.entry.id).level;
  }
  return 0;
}

/** Custom-set characters for the flashcard pool: a saved set when
 *  customSetId resolves, otherwise the live customSelection. */
function customPoolCharacters(config: FlashcardConfig, ctx: FlashcardContext): Set<string> {
  const characters = config.customSetId
    ? (loadSetCharacters(ctx.customSets, config.customSetId) ?? [])
    : [...ctx.customSelection];
  return new Set(characters);
}

function kanaPoolEntries(
  deckId: DeckId,
  filter: FlashcardPoolFilter,
  ctx: FlashcardContext,
): FlashcardPoolEntry[] {
  const entries = getDeckEntries(deckId, ctx.includeDakuten).filter(
    (entry): entry is KanaEntry => isKanaEntry(entry) && entry.quiz,
  );
  if (filter === "all") return entries.map((entry) => ({ deckId, entry }));

  const seen = new Set(ctx.seenCorrect[deckId] ?? []);
  const weakIds = new Set(weakKanaIds(ctx.kanaMastery, ctx.now));
  return entries
    .filter((entry) => {
      const mastery = getKanaMastery(ctx.kanaMastery, entry.id);
      if (filter === "unmastered") return mastery.level < MASTERED_LEVEL;
      // weak = never answered correctly OR low-level/recently-wrong —
      // mirrors the survival "weak" pool (unseen) plus mastery signal
      return !seen.has(entry.id) || weakIds.has(entry.id);
    })
    .map((entry) => ({ deckId, entry }));
}

function kanjiPoolEntries(
  filter: FlashcardPoolFilter,
  config: FlashcardConfig,
  ctx: FlashcardContext,
): FlashcardPoolEntry[] {
  const entries = KANJI_N5 as readonly KanjiN5Entry[];
  if (filter === "all") return entries.map((entry) => ({ deckId: "kanji-n5" as DeckId, entry }));
  if (filter === "custom") {
    const wanted = customPoolCharacters(config, ctx);
    return entries
      .filter((entry) => wanted.has(entry.character))
      .map((entry) => ({ deckId: "kanji-n5" as DeckId, entry }));
  }
  const weakIds = new Set(weakKanjiIds(ctx.kanjiMastery, ctx.now));
  return entries
    .filter((entry) => {
      const record = ctx.kanjiMastery[entry.character];
      if (filter === "unmastered") return !isKanjiMastered(record);
      return weakIds.has(entry.character);
    })
    .map((entry) => ({ deckId: "kanji-n5" as DeckId, entry }));
}

function vocabPoolEntries(
  filter: FlashcardPoolFilter,
  ctx: FlashcardContext,
): FlashcardPoolEntry[] {
  const entries = VOCAB_OPPOSITES;
  if (filter === "all") return entries.map((entry) => ({ deckId: "vocab-opposites" as DeckId, entry }));
  // custom sets are kanji characters — vocab contributes nothing so a
  // hand-picked kanji session isn't diluted by the full vocab deck
  if (filter === "custom") return [];

  const seen = new Set(ctx.seenCorrect["vocab-opposites"] ?? []);
  const weakIds = new Set(weakVocabOppositeIds(ctx.vocabMastery, ctx.now));
  return entries
    .filter((entry) => {
      const mastery = getKanaMastery(ctx.vocabMastery, entry.id);
      if (filter === "unmastered") return mastery.level < MASTERED_LEVEL;
      // weak = never answered correctly OR low-level/recently-wrong —
      // mirrors kanaPoolEntries (custom sets are kanji-only)
      return !seen.has(entry.id) || weakIds.has(entry.id);
    })
    .map((entry) => ({ deckId: "vocab-opposites" as DeckId, entry }));
}

/** Resolve the flashcard pool for a config: deck selection, pool filter,
 *  and custom-set restriction. Custom sets are kanji characters: vocab
 *  contributes nothing, kana falls through to its weak branch. */
export function resolveFlashcardPool(
  config: FlashcardConfig,
  ctx: FlashcardContext,
): FlashcardPoolEntry[] {
  const decks = config.deckId === "mixed" ? FLASHCARD_DECKS : [config.deckId];
  const out: FlashcardPoolEntry[] = [];
  for (const deckId of decks) {
    if (deckId === "kanji-n5") {
      out.push(...kanjiPoolEntries(config.poolFilter, config, ctx));
    } else if (deckId === "vocab-opposites") {
      out.push(...vocabPoolEntries(config.poolFilter, ctx));
    } else {
      out.push(...kanaPoolEntries(deckId, config.poolFilter, ctx));
    }
  }
  return out;
}

/* ---------- answer evaluation ---------- */

/** Single normalizer for every accepted-answer set: lowercase, collapse all
 *  non-alphanumeric runs to a single space. Works for romaji (no spaces) and
 *  English meanings alike. */
export function normalizeRecallText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const MEANING_MIN_SEGMENT = 3;

/** Hand-maintained extra accepted meanings per kanji character, already
 *  normalized. Keep tiny — segment matching covers most cases. */
const MEANING_ALIASES: Readonly<Record<string, readonly string[]>> = {
  // "big; large" style synonyms can be added here if QA shows rejections
};

/** Accepted normalized meaning strings for a kanji: the full meaning plus
 *  each `;`/`,`-separated segment of at least MEANING_MIN_SEGMENT chars. */
export function kanjiMeaningAccepted(entry: KanjiN5Entry): string[] {
  const out = new Set<string>();
  const full = normalizeRecallText(entry.meaning);
  if (full) out.add(full);
  for (const segment of entry.meaning.split(/[;,]/)) {
    const normalized = normalizeRecallText(segment);
    if (normalized.length >= MEANING_MIN_SEGMENT) out.add(normalized);
  }
  for (const alias of MEANING_ALIASES[entry.character] ?? []) {
    const normalized = normalizeRecallText(alias);
    if (normalized) out.add(normalized);
  }
  return [...out];
}

/** All accepted normalized romaji readings for a kanji (onyomi + kunyomi,
 *  each expanded through romajiVariants). */
export function kanjiReadingAccepted(entry: KanjiN5Entry): string[] {
  const out = new Set<string>();
  for (const reading of kanjiAllReadings(entry)) {
    for (const variant of romajiVariants(reading)) {
      const normalized = normalizeRecallText(variant);
      if (normalized) out.add(normalized);
    }
  }
  return [...out];
}

/** Accepted normalized romaji answers for a kana entry. */
export function kanaAccepted(entry: KanaEntry): string[] {
  const out = new Set<string>();
  for (const value of [...entry.accepted, ...romajiVariants(entry.romaji)]) {
    const normalized = normalizeRecallText(value);
    if (normalized) out.add(normalized);
  }
  return [...out];
}

/** Accepted normalized romaji answers for a vocab entry. */
export function vocabReadingAccepted(entry: VocabOppositeEntry): string[] {
  const out = new Set<string>();
  for (const variant of romajiVariants(entry.romaji)) {
    const normalized = normalizeRecallText(variant);
    if (normalized) out.add(normalized);
  }
  return [...out];
}

/** Accepted normalized English-gloss answers for a vocab entry: the full
 *  gloss plus each `;`/`,`-separated segment of at least
 *  MEANING_MIN_SEGMENT chars — same rule as kanjiMeaningAccepted. */
export function vocabMeaningAccepted(entry: VocabOppositeEntry): string[] {
  const out = new Set<string>();
  const full = normalizeRecallText(entry.english);
  if (full) out.add(full);
  for (const segment of entry.english.split(/[;,]/)) {
    const normalized = normalizeRecallText(segment);
    if (normalized.length >= MEANING_MIN_SEGMENT) out.add(normalized);
  }
  return [...out];
}

/** All accepted normalized answers for a vocab entry (romaji or English
 *  meaning — the type challenge tests whichever the player recalls). */
export function vocabAccepted(entry: VocabOppositeEntry): string[] {
  return [...new Set([...vocabReadingAccepted(entry), ...vocabMeaningAccepted(entry)])];
}

/** Check a typed answer against the question's accepted set. */
export function checkRecallText(question: QuizQuestion, value: string): boolean {
  const accepted = question.freeTextAccepted;
  if (!accepted || accepted.length === 0) return false;
  const normalized = normalizeRecallText(value);
  return normalized.length > 0 && accepted.includes(normalized);
}

/** Which mastery kind a typed kanji answer represents: "reading" when it
 *  matches the reading subset (and not a meaning), "meaning" otherwise.
 *  Falls back to the question's assigned kind for ambiguous matches. */
export function recallTextKind(question: QuizQuestion, value: string): QuestionKind | undefined {
  if (!question.freeTextAccepted) return question.kind;
  const normalized = normalizeRecallText(value);
  if (!normalized) return question.kind;
  const isReading = question.freeTextReadingAccepted?.includes(normalized) ?? false;
  const isMeaning = question.freeTextAccepted.includes(normalized) && !isReading;
  if (isReading && !isMeaning) return "reading";
  if (isMeaning) return "meaning";
  return question.kind;
}

/* ---------- card building ---------- */

/** Kanji mastery kind for a card: "mixed" alternates meaning/reading so
 *  self-graded sessions still balance mastery growth across both kinds. */
function cardKind(config: FlashcardConfig, index: number): QuestionKind {
  const kind = config.questionKind ?? "mixed";
  if (kind === "mixed") return index % 2 === 0 ? "meaning" : "reading";
  return kind;
}

/** Weakest-first ordering shared by pool sizing (setup preview) and the
 *  actual session: shuffle ties, sort by mastery level ascending so failed
 *  and low-level cards resurface early. Pools smaller than the session
 *  size cycle (customSetTargetCount cap) so tiny sets still fill sessions. */
export function orderRecallPool(
  pool: readonly FlashcardPoolEntry[],
  ctx: FlashcardContext,
  sessionSize: FlashcardSessionSize,
): FlashcardPoolEntry[] {
  if (pool.length === 0) return [];
  const ordered = shuffle(pool).sort(
    (a, b) => poolEntryLevel(a, ctx) - poolEntryLevel(b, ctx),
  );
  const target =
    sessionSize === "all" ? ordered.length : Math.min(sessionSize, customSetTargetCount(ordered.length));
  const selected: FlashcardPoolEntry[] = [];
  while (selected.length < target) {
    selected.push(...shuffle(ordered));
  }
  return selected.slice(0, target);
}

function kanaCard(entry: KanaEntry, deckId: DeckId): QuizQuestion {
  const card: FlashcardCardData = {
    readings: [entry.romaji],
    meanings: [],
  };
  return {
    itemId: entry.id,
    itemLabel: entry.kana,
    prompt: entry.kana,
    promptHint: deckId === "hiragana" ? "Hiragana" : "Katakana",
    speak: entry.kana,
    options: [],
    answerIndex: -1,
    answerLabel: entry.romaji,
    originDeckId: deckId,
    card,
  };
}

function kanjiCard(entry: KanjiN5Entry, config: FlashcardConfig, index: number): QuizQuestion {
  const kind = cardKind(config, index);
  const readings = [...new Set(kanjiAllReadings(entry))];
  const readingsKana = [...new Set([...entry.onyomi, ...entry.kunyomi].map((r) => r.kana))];
  const meanings = entry.meaning
    .split(/[;,]/)
    .map((segment) => segment.trim())
    .filter(Boolean);
  const card: FlashcardCardData = {
    readings,
    readingsKana,
    meanings,
    example: entry.example,
    category: KANJI_CATEGORY_LABELS[entry.category],
  };
  const question: QuizQuestion = {
    itemId: entry.character,
    itemLabel: entry.character,
    prompt: entry.character,
    promptHint: `Kanji N5 · ${KANJI_CATEGORY_LABELS[entry.category]}`,
    speak: entry.example.word,
    options: [],
    answerIndex: -1,
    answerLabel: `${entry.meaning} · ${kanjiPrimaryReading(entry)}`,
    kind,
    originDeckId: "kanji-n5",
    card,
  };
  if (config.challengeMode !== "type") return question;

  const configured = config.questionKind ?? "mixed";
  if (configured === "meaning") {
    return {
      ...question,
      typePrompt: "Type the meaning",
      freeTextAccepted: kanjiMeaningAccepted(entry),
      freeTextCanonical: entry.meaning,
    };
  }
  if (configured === "reading") {
    return {
      ...question,
      typePrompt: "Type the reading (romaji)",
      freeTextAccepted: kanjiReadingAccepted(entry),
      freeTextReadingAccepted: kanjiReadingAccepted(entry),
      freeTextCanonical: kanjiPrimaryReading(entry),
    };
  }
  // mixed: accept meaning OR any reading; submitRecallText credits the
  // kind that actually matched via freeTextReadingAccepted
  const meaningsAccepted = kanjiMeaningAccepted(entry);
  const readingsAccepted = kanjiReadingAccepted(entry);
  return {
    ...question,
    typePrompt: "Type the meaning or reading",
    freeTextAccepted: [...new Set([...meaningsAccepted, ...readingsAccepted])],
    freeTextReadingAccepted: readingsAccepted,
    freeTextCanonical: `${entry.meaning} · ${kanjiPrimaryReading(entry)}`,
  };
}

function kanaTypeFields(entry: KanaEntry, question: QuizQuestion): QuizQuestion {
  return {
    ...question,
    typePrompt: "Type the romaji",
    freeTextAccepted: kanaAccepted(entry),
    freeTextCanonical: entry.romaji,
  };
}

/** Vocab flashcard: front = the word, back = romaji/kana/meaning plus the
 *  opposite partner rendered through the shared `example` block. */
function vocabCard(entry: VocabOppositeEntry, config: FlashcardConfig): QuizQuestion {
  const opposite = getVocabOppositeById(entry.oppositeId);
  const meanings = entry.english
    .split(/[;,]/)
    .map((segment) => segment.trim())
    .filter(Boolean);
  const card: FlashcardCardData = {
    readings: [entry.romaji],
    readingsKana: [entry.kana],
    meanings,
    ...(opposite
      ? {
          example: {
            word: opposite.word,
            reading: `${opposite.kana} (${opposite.romaji})`,
            meaning: `Opposite — ${opposite.english}`,
          },
        }
      : {}),
    category: VOCAB_OPPOSITE_CATEGORY_LABELS[entry.category],
  };
  const question: QuizQuestion = {
    itemId: entry.id,
    itemLabel: entry.word,
    prompt: entry.word,
    promptHint: `Opposite Words · ${VOCAB_OPPOSITE_CATEGORY_LABELS[entry.category]}`,
    speak: entry.word,
    options: [],
    answerIndex: -1,
    answerLabel: `${entry.english} · ${entry.romaji}`,
    originDeckId: "vocab-opposites",
    card,
  };
  if (config.challengeMode !== "type") return question;
  return {
    ...question,
    typePrompt: "Type the romaji or meaning",
    freeTextAccepted: vocabAccepted(entry),
    freeTextReadingAccepted: vocabReadingAccepted(entry),
    freeTextCanonical: `${entry.romaji} · ${entry.english}`,
  };
}

/**
 * Build the flashcard round: each pool entry becomes a QuizQuestion whose
 * `card` field carries the back-face data. Options are empty — grading is
 * self-reported via gradeFlashcard or the type challenge.
 */
export function buildFlashcardQuestions(
  pool: readonly FlashcardPoolEntry[],
  config: FlashcardConfig,
  ctx: FlashcardContext,
): QuizQuestion[] {
  const round = orderRecallPool(pool, ctx, config.sessionSize);
  return round.map((item, index) => {
    if (item.deckId === "kanji-n5" && isKanjiEntry(item.entry)) {
      return kanjiCard(item.entry as KanjiN5Entry, config, index);
    }
    if (item.deckId === "vocab-opposites" && isVocabOppositeEntry(item.entry)) {
      return vocabCard(item.entry, config);
    }
    if (isKanaEntry(item.entry)) {
      const base = kanaCard(item.entry as KanaEntry, item.deckId);
      return config.challengeMode === "type" ? kanaTypeFields(item.entry as KanaEntry, base) : base;
    }
    // unreachable: pool entries are always kana, kanji, or vocab
    return kanjiCard(KANJI_N5[0], config, index);
  });
}
