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
import { isObjectiveReviewDue } from "./srs";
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
  KanaPoolType,
  KanjiItemMastery,
  KanjiN5Entry,
  QuestionKind,
  QuizQuestion,
  ReviewRecord,
  VocabOppositeEntry,
} from "../types";

/** One resolved pool card: the deck it came from plus its entry. */
export interface FlashcardPoolEntry {
  deckId: DeckId;
  entry: DeckEntry;
}

/** Everything pool resolution and card building need from app state. */
export interface FlashcardContext {
  kanaTypes: readonly KanaPoolType[];
  kanjiMastery: Readonly<Record<string, KanjiItemMastery>>;
  kanaMastery: Readonly<Record<string, KanaItemMastery>>;
  vocabMastery: Readonly<Record<string, KanaItemMastery>>;
  seenCorrect: Readonly<Record<DeckId, readonly string[]>>;
  customSets: readonly CustomStudySet[];
  customSelection: readonly string[];
  /** Leitner review schedule for the "due" pool filter. Keys are
   *  `${deckId}:${itemId}` (legacy) or `${deckId}:${itemId}:${objective}`;
   *  an item is due when ANY of its objective records is due. Absent/empty
   *  → the due filter yields nothing */
  reviewSchedule?: Readonly<Record<string, ReviewRecord>>;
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

/** Stable item id for review-key/mastery lookups across deck entry shapes:
 *  kana/vocab use `id`, kanji uses `character`. */
function poolItemId(entry: DeckEntry): string {
  return "id" in entry ? entry.id : entry.character;
}

/* ---------- SRS objectives & due filtering ---------- */

/** The SRS objective a card variant produces — must match the `objective`
 *  stamped on the built QuizQuestion. */
function variantObjective(
  deckId: DeckId,
  direction: "standard" | "reverse",
  kind: QuestionKind | undefined,
  isType: boolean,
): string {
  if (deckId === "kanji-n5") {
    if (isType) return kind ?? "meaning";
    return direction === "reverse" ? `production-${kind ?? "meaning"}` : (kind ?? "meaning");
  }
  return direction === "reverse" ? "production" : "recognition";
}

/** Directions a config can produce: type mode is always item → answer. */
function allowedDirections(config: FlashcardConfig): ("standard" | "reverse")[] {
  if (config.challengeMode === "type") return ["standard"];
  return config.direction === "mixed" ? ["standard", "reverse"] : [config.direction];
}

/** Kinds a config can produce — kanji only; "mixed" means both. */
function allowedKinds(config: FlashcardConfig, isKanji: boolean): (QuestionKind | undefined)[] {
  if (!isKanji) return [undefined];
  const kind = config.questionKind ?? "mixed";
  return kind === "mixed" ? ["meaning", "reading"] : [kind];
}

/** Every (direction, kind) variant the config can build for this item,
 *  paired with its SRS objective. */
function* cardVariants(
  item: FlashcardPoolEntry,
  config: FlashcardConfig,
): Generator<{ direction: "standard" | "reverse"; kind: QuestionKind | undefined; objective: string }> {
  const isKanji = item.deckId === "kanji-n5";
  const isType = config.challengeMode === "type";
  for (const direction of allowedDirections(config)) {
    for (const kind of allowedKinds(config, isKanji)) {
      yield {
        direction,
        kind,
        objective: variantObjective(item.deckId, direction, kind, isType),
      };
    }
  }
}

/** "due" eligibility: the item enters the pool when at least one variant
 *  the config can actually produce has a due objective record. */
function itemHasDueVariant(item: FlashcardPoolEntry, config: FlashcardConfig, ctx: FlashcardContext): boolean {
  const schedule = ctx.reviewSchedule;
  if (!schedule) return false;
  const now = ctx.now ?? Date.now();
  const itemId = poolItemId(item.entry);
  for (const variant of cardVariants(item, config)) {
    if (isObjectiveReviewDue(schedule, item.deckId, itemId, variant.objective, now)) return true;
  }
  return false;
}

/** Pick the card variant whose objective is due. Multiple due objectives →
 *  random pick (session variety); none → deterministic default (the pool
 *  filter should have excluded the item, this is only a safety net). */
function pickDueVariant(
  item: FlashcardPoolEntry,
  config: FlashcardConfig,
  ctx: FlashcardContext,
  fallback: { direction: "standard" | "reverse"; kind: QuestionKind },
): { direction: "standard" | "reverse"; kind: QuestionKind | undefined } {
  const schedule = ctx.reviewSchedule;
  if (!schedule) return fallback;
  const now = ctx.now ?? Date.now();
  const itemId = poolItemId(item.entry);
  const due = [...cardVariants(item, config)].filter((variant) =>
    isObjectiveReviewDue(schedule, item.deckId, itemId, variant.objective, now),
  );
  if (due.length === 0) return fallback;
  const pick = due[Math.floor(Math.random() * due.length)];
  return { direction: pick.direction, kind: pick.kind ?? fallback.kind };
}

function kanaPoolEntries(
  deckId: DeckId,
  filter: FlashcardPoolFilter,
  config: FlashcardConfig,
  ctx: FlashcardContext,
): FlashcardPoolEntry[] {
  const entries = getDeckEntries(deckId, ctx.kanaTypes).filter(
    (entry): entry is KanaEntry => isKanaEntry(entry) && entry.quiz,
  );
  const pool = entries.map((entry) => ({ deckId, entry }));
  if (filter === "all") return pool;
  if (filter === "due") return pool.filter((item) => itemHasDueVariant(item, config, ctx));

  const seen = new Set(ctx.seenCorrect[deckId] ?? []);
  const weakIds = new Set(weakKanaIds(ctx.kanaMastery, ctx.now));
  return pool.filter(({ entry }) => {
    const id = poolItemId(entry);
    const mastery = getKanaMastery(ctx.kanaMastery, id);
    if (filter === "unmastered") return mastery.level < MASTERED_LEVEL;
    // weak = never answered correctly OR low-level/recently-wrong —
    // mirrors the survival "weak" pool (unseen) plus mastery signal
    return !seen.has(id) || weakIds.has(id);
  });
}

function kanjiPoolEntries(
  filter: FlashcardPoolFilter,
  config: FlashcardConfig,
  ctx: FlashcardContext,
): FlashcardPoolEntry[] {
  const entries = KANJI_N5 as readonly KanjiN5Entry[];
  const pool = entries.map((entry) => ({ deckId: "kanji-n5" as DeckId, entry }));
  if (filter === "all") return pool;
  if (filter === "due") return pool.filter((item) => itemHasDueVariant(item, config, ctx));
  if (filter === "custom") {
    const wanted = customPoolCharacters(config, ctx);
    return pool.filter((item) => wanted.has((item.entry as KanjiN5Entry).character));
  }
  const weakIds = new Set(weakKanjiIds(ctx.kanjiMastery, ctx.now));
  return pool.filter(({ entry }) => {
    const record = ctx.kanjiMastery[(entry as KanjiN5Entry).character];
    if (filter === "unmastered") return !isKanjiMastered(record);
    return weakIds.has((entry as KanjiN5Entry).character);
  });
}

function vocabPoolEntries(
  filter: FlashcardPoolFilter,
  config: FlashcardConfig,
  ctx: FlashcardContext,
): FlashcardPoolEntry[] {
  const entries = VOCAB_OPPOSITES;
  const pool = entries.map((entry) => ({ deckId: "vocab-opposites" as DeckId, entry }));
  if (filter === "all") return pool;
  if (filter === "due") return pool.filter((item) => itemHasDueVariant(item, config, ctx));
  // custom sets are kanji characters — vocab contributes nothing so a
  // hand-picked kanji session isn't diluted by the full vocab deck
  if (filter === "custom") return [];

  const seen = new Set(ctx.seenCorrect["vocab-opposites"] ?? []);
  const weakIds = new Set(weakVocabOppositeIds(ctx.vocabMastery, ctx.now));
  return pool.filter(({ entry }) => {
    const mastery = getKanaMastery(ctx.vocabMastery, (entry as VocabOppositeEntry).id);
    if (filter === "unmastered") return mastery.level < MASTERED_LEVEL;
    // weak = never answered correctly OR low-level/recently-wrong —
    // mirrors kanaPoolEntries (custom sets are kanji-only)
    return !seen.has((entry as VocabOppositeEntry).id) || weakIds.has((entry as VocabOppositeEntry).id);
  });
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
      out.push(...vocabPoolEntries(config.poolFilter, config, ctx));
    } else {
      out.push(...kanaPoolEntries(deckId, config.poolFilter, config, ctx));
    }
  }
  // missed-card review rounds restrict the pool to the graded itemIds
  if (config.itemIds && config.itemIds.length > 0) {
    const wanted = new Set(config.itemIds);
    return out.filter((item) => wanted.has(poolItemId(item.entry)));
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

/** Accepted normalized romaji answers for a kana entry. Extended foreign
 *  sounds skip romajiVariants — generic kunrei swaps would accept wrong
 *  readings (ティ "ti" → "chi", ディ "di" → "ji", トゥ "tu" → "tsu",
 *  ウォ "wo" → "o"), so only the explicit accepted list applies. */
export function kanaAccepted(entry: KanaEntry): string[] {
  const out = new Set<string>();
  const values =
    entry.type === "extended"
      ? [...entry.accepted]
      : [...entry.accepted, ...romajiVariants(entry.romaji)];
  for (const value of values) {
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

/** Card direction for one card: "mixed" flips a coin per card so coverage
 *  isn't correlated with question kind; the type challenge always asks
 *  item → answer (you can't type a glyph you haven't seen). */
function cardDirection(config: FlashcardConfig): "standard" | "reverse" {
  if (config.challengeMode === "type" || config.direction !== "mixed") {
    return config.direction === "reverse" && config.challengeMode !== "type"
      ? "reverse"
      : "standard";
  }
  return Math.random() < 0.5 ? "standard" : "reverse";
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

function kanaCard(
  entry: KanaEntry,
  deckId: DeckId,
  direction: "standard" | "reverse",
): QuizQuestion {
  const script = deckId === "hiragana" ? "Hiragana" : "Katakana";
  if (direction === "reverse") {
    // romaji → kana: the glyph is the answer, revealed big on the back
    return {
      itemId: entry.id,
      itemLabel: entry.kana,
      prompt: entry.romaji,
      promptHint: `${script} · reverse`,
      speak: entry.kana,
      options: [],
      answerIndex: -1,
      answerLabel: entry.kana,
      originDeckId: deckId,
      // romaji → kana is glyph production; kana → romaji is recognition
      objective: direction === "reverse" ? "production" : "recognition",
      card: {
        readings: [],
        meanings: [entry.romaji],
        answerGlyph: entry.kana,
        answerNote: "Which kana makes this sound?",
      },
    };
  }
  const card: FlashcardCardData = {
    readings: [entry.romaji],
    meanings: [],
  };
  return {
    itemId: entry.id,
    itemLabel: entry.kana,
    prompt: entry.kana,
    promptHint: script,
    speak: entry.kana,
    options: [],
    answerIndex: -1,
    answerLabel: entry.romaji,
    originDeckId: deckId,
    objective: "recognition",
    card,
  };
}

function kanjiCard(
  entry: KanjiN5Entry,
  config: FlashcardConfig,
  direction: "standard" | "reverse",
  kind: QuestionKind,
): QuizQuestion {
  const readings = [...new Set(kanjiAllReadings(entry))];
  const readingsKana = [...new Set([...entry.onyomi, ...entry.kunyomi].map((r) => r.kana))];
  const meanings = entry.meaning
    .split(/[;,]/)
    .map((segment) => segment.trim())
    .filter(Boolean);
  const categoryLabel = KANJI_CATEGORY_LABELS[entry.category];
  const card: FlashcardCardData = {
    readings,
    readingsKana,
    meanings,
    example: entry.example,
    category: categoryLabel,
  };
  if (direction === "reverse") {
    // meaning/reading → kanji: prompt is the recall cue, the character is
    // the answer glyph on the back
    const prompt =
      kind === "reading"
        ? `${readingsKana[0] ?? kanjiPrimaryReading(entry)} (${kanjiPrimaryReading(entry)})`
        : entry.meaning;
    return {
      itemId: entry.character,
      itemLabel: entry.character,
      prompt,
      promptHint: `Kanji N5 · ${categoryLabel} · reverse`,
      speak: entry.example.word,
      options: [],
      answerIndex: -1,
      answerLabel: entry.character,
      kind,
      originDeckId: "kanji-n5",
      // cue → glyph is production of the kanji; the kind still distinguishes
      // meaning-cued from reading-cued production
      objective: `production-${kind}`,
      card: { ...card, answerGlyph: entry.character, answerNote: "Which kanji?" },
    };
  }
  const question: QuizQuestion = {
    itemId: entry.character,
    itemLabel: entry.character,
    prompt: entry.character,
    promptHint: `Kanji N5 · ${categoryLabel}`,
    speak: entry.example.word,
    options: [],
    answerIndex: -1,
    answerLabel: `${entry.meaning} · ${kanjiPrimaryReading(entry)}`,
    kind,
    originDeckId: "kanji-n5",
    // glyph → meaning/reading recall; kind keeps the two skills separate
    objective: kind,
    card,
  };
  if (config.challengeMode !== "type") return question;

  // the card's kind was resolved before the learner answers, so every type
  // card has one explicit objective — "mixed" alternates meaning/reading
  // cards just like flip mode instead of accepting either answer
  if (kind === "reading") {
    return {
      ...question,
      typePrompt: "Type the reading (romaji)",
      freeTextAccepted: kanjiReadingAccepted(entry),
      freeTextReadingAccepted: kanjiReadingAccepted(entry),
      freeTextCanonical: kanjiPrimaryReading(entry),
    };
  }
  return {
    ...question,
    typePrompt: "Type the meaning",
    freeTextAccepted: kanjiMeaningAccepted(entry),
    freeTextCanonical: entry.meaning,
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
function vocabCard(
  entry: VocabOppositeEntry,
  config: FlashcardConfig,
  direction: "standard" | "reverse",
): QuizQuestion {
  const opposite = getVocabOppositeById(entry.oppositeId);
  const meanings = entry.english
    .split(/[;,]/)
    .map((segment) => segment.trim())
    .filter(Boolean);
  const categoryLabel = VOCAB_OPPOSITE_CATEGORY_LABELS[entry.category];
  const example = opposite
    ? {
        example: {
          word: opposite.word,
          reading: `${opposite.kana} (${opposite.romaji})`,
          meaning: `Opposite — ${opposite.english}`,
        },
      }
    : {};
  if (direction === "reverse") {
    // meaning → word: the Japanese word is the answer glyph
    return {
      itemId: entry.id,
      itemLabel: entry.word,
      prompt: entry.english,
      promptHint: `Opposite Words · ${categoryLabel} · reverse`,
      speak: entry.word,
      options: [],
      answerIndex: -1,
      answerLabel: `${entry.word} (${entry.romaji})`,
      originDeckId: "vocab-opposites",
      objective: "production",
      card: {
        readings: [entry.romaji],
        readingsKana: [entry.kana],
        meanings,
        ...example,
        category: categoryLabel,
        answerGlyph: entry.word,
        answerNote: "Which word means this?",
      },
    };
  }
  const card: FlashcardCardData = {
    readings: [entry.romaji],
    readingsKana: [entry.kana],
    meanings,
    ...example,
    category: categoryLabel,
  };
  const question: QuizQuestion = {
    itemId: entry.id,
    itemLabel: entry.word,
    prompt: entry.word,
    promptHint: `Opposite Words · ${categoryLabel}`,
    speak: entry.word,
    options: [],
    answerIndex: -1,
    answerLabel: `${entry.english} · ${entry.romaji}`,
    originDeckId: "vocab-opposites",
    objective: "recognition",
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
  const isDue = config.poolFilter === "due" && ctx.reviewSchedule !== undefined;
  return round.map((item, index) => {
    // resolve the card's (direction, kind) before building: in due mode
    // pick the variant whose SRS objective is actually overdue so a due
    // meaning card can't silently become a non-due reading card
    const variant = isDue
      ? pickDueVariant(item, config, ctx, {
          direction: cardDirection(config),
          kind: cardKind(config, index),
        })
      : { direction: cardDirection(config), kind: cardKind(config, index) };
    const direction = variant.direction;
    if (item.deckId === "kanji-n5" && isKanjiEntry(item.entry)) {
      return kanjiCard(item.entry as KanjiN5Entry, config, direction, variant.kind ?? cardKind(config, index));
    }
    if (item.deckId === "vocab-opposites" && isVocabOppositeEntry(item.entry)) {
      return vocabCard(item.entry, config, direction);
    }
    if (isKanaEntry(item.entry)) {
      const base = kanaCard(item.entry as KanaEntry, item.deckId, direction);
      return config.challengeMode === "type" ? kanaTypeFields(item.entry as KanaEntry, base) : base;
    }
    // unreachable: pool entries are always kana, kanji, or vocab
    return kanjiCard(KANJI_N5[0], config, direction, variant.kind ?? "meaning");
  });
}
