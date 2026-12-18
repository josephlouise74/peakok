import { HIRAGANA_ENTRIES } from "./hiragana";
import { KATAKANA_ENTRIES } from "./katakana";
import { KANJI_N5 } from "./kanjiN5";
import { VOCAB_OPPOSITES, VOCAB_OPPOSITE_CATEGORY_LABELS } from "./vocabOpposites";
import { shuffle } from "../game/logic";
import { romajiVariants } from "../game/logic";
import type {
  Deck,
  DeckId,
  DeckEntry,
  KanaEntry,
  KanaPoolType,
  KanaType,
  KanjiChallenge,
  KanjiN5Entry,
  KanjiReading,
  PackQuizKind,
  VocabOppositeEntry,
  QuestionKind,
  QuizQuestion,
} from "../types";

export const KANA_SPEEDRUN_COUNT = 20;
export const KANJI_SPEEDRUN_COUNT = 10;
export const SPEEDRUN_QUESTION_COUNT: Record<DeckId, number> = {
  hiragana: KANA_SPEEDRUN_COUNT,
  katakana: KANA_SPEEDRUN_COUNT,
  "kanji-n5": KANJI_SPEEDRUN_COUNT,
  "vocab-opposites": 20,
};
export const SURVIVAL_TARGET_CORRECT = 15;
export const SURVIVAL_MAX_LIVES = 3;

/** Every quiz-eligible kana category, in canonical order. */
export const ALL_KANA_TYPES: readonly KanaPoolType[] = [
  "basic",
  "dakuten",
  "handakuten",
  "yoon",
  "extended",
];

const KANA_POOL_TYPE_SET = new Set<string>(ALL_KANA_TYPES);

/** Deduped, ordered list of valid pool types; empty input → ALL_KANA_TYPES
 *  (an empty selection is never a valid pool). */
export function sanitizeKanaTypes(raw: unknown): KanaPoolType[] {
  if (!Array.isArray(raw)) return [...ALL_KANA_TYPES];
  const seen = new Set<KanaPoolType>();
  for (const value of raw) {
    if (typeof value === "string" && KANA_POOL_TYPE_SET.has(value)) {
      seen.add(value as KanaPoolType);
    }
  }
  if (seen.size === 0) return [...ALL_KANA_TYPES];
  return ALL_KANA_TYPES.filter((type) => seen.has(type));
}

/** UI-level quiz-pool groups: the learner toggles whole groups, each of
 *  which maps to one or more KanaType values. "dakuten" bundles
 *  dakuten+handakuten; "extended" bundles yōon contracted sounds and the
 *  foreign-loanword extended kana. */
export interface KanaPoolGroup {
  id: "basic" | "dakuten" | "extended";
  label: string;
  types: readonly KanaPoolType[];
}

export const KANA_POOL_GROUPS: readonly KanaPoolGroup[] = [
  { id: "basic", label: "Basic", types: ["basic"] },
  { id: "dakuten", label: "Dakuten", types: ["dakuten", "handakuten"] },
  { id: "extended", label: "Yōon & extended", types: ["yoon", "extended"] },
];

/** Group ids implied by a flat type selection (a group is "on" when every
 *  one of its types is selected). */
export function kanaPoolGroupsForTypes(types: readonly KanaPoolType[]): Set<KanaPoolGroup["id"]> {
  const selected = new Set(types);
  const groups = new Set<KanaPoolGroup["id"]>();
  for (const group of KANA_POOL_GROUPS) {
    if (group.types.every((type) => selected.has(type))) groups.add(group.id);
  }
  return groups;
}

/** Flatten group ids into the deduped type list getDeckEntries expects. */
export function kanaTypesForGroups(groups: readonly KanaPoolGroup["id"][]): KanaPoolType[] {
  const wanted = new Set(groups);
  const out = new Set<KanaPoolType>();
  for (const group of KANA_POOL_GROUPS) {
    if (wanted.has(group.id)) for (const type of group.types) out.add(type);
  }
  return ALL_KANA_TYPES.filter((type) => out.has(type));
}

export function isKanaDeckId(deckId: DeckId): boolean {
  return deckId === "hiragana" || deckId === "katakana";
}

/** Quiz-eligible kana entries for a deck restricted to the given pool types. */
export function kanaEntriesForTypes(
  deckId: DeckId,
  types: readonly KanaPoolType[],
): readonly KanaEntry[] {
  if (!isKanaDeckId(deckId)) return [];
  const entries = deckId === "hiragana" ? HIRAGANA_ENTRIES : KATAKANA_ENTRIES;
  const wanted = new Set<KanaType>(types);
  return entries.filter((entry) => entry.quiz && wanted.has(entry.type));
}

/** Per-group quiz counts for the pool selector badges. */
export function kanaGroupCounts(deckId: DeckId): Record<KanaPoolGroup["id"], number> {
  const entries = isKanaDeckId(deckId)
    ? deckId === "hiragana"
      ? HIRAGANA_ENTRIES
      : KATAKANA_ENTRIES
    : [];
  const counts = { basic: 0, dakuten: 0, extended: 0 };
  for (const entry of entries) {
    if (!entry.quiz) continue;
    for (const group of KANA_POOL_GROUPS) {
      if ((group.types as readonly KanaType[]).includes(entry.type)) counts[group.id] += 1;
    }
  }
  return counts;
}

/** Number of quiz-eligible entries in the current pool selection. */
export function kanaPoolCount(deckId: DeckId, types: readonly KanaPoolType[]): number {
  return isKanaDeckId(deckId) ? kanaEntriesForTypes(deckId, types).length : 0;
}

export const DECKS: readonly Deck[] = [
  {
    id: "hiragana",
    name: "Hiragana",
    nativeName: "ひらがな",
    count: 112,
    quizCount: 112,
    colorToken: "--deck-hiragana",
    modes: ["study", "speedrun", "survival", "typeRomaji"],
    hasDakutenToggle: true,
    hasChallengeChoice: false,
  },
  {
    id: "katakana",
    name: "Katakana",
    nativeName: "カタカナ",
    count: 150,
    quizCount: 149,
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
  {
    id: "vocab-opposites",
    name: "Opposite Words",
    nativeName: "反意語",
    count: VOCAB_OPPOSITES.length,
    quizCount: VOCAB_OPPOSITES.length,
    colorToken: "--deck-vocab",
    modes: ["study", "speedrun", "survival"],
    hasDakutenToggle: false,
    hasChallengeChoice: false,
  },
];

export function getDeck(deckId: DeckId): Deck {
  const deck = DECKS.find((entry) => entry.id === deckId);
  if (!deck) throw new Error(`Unknown deck: ${deckId}`);
  return deck;
}

/** Study entries for a deck. Kana decks return quiz-eligible entries whose
 *  type is in `kanaTypes` (pass ALL_KANA_TYPES for the full set). Non-kana
 *  decks ignore the pool selection. */
export function getDeckEntries(
  deckId: DeckId,
  kanaTypes: readonly KanaPoolType[] = ALL_KANA_TYPES,
): readonly DeckEntry[] {
  switch (deckId) {
    case "hiragana":
      return kanaEntriesForTypes(deckId, kanaTypes);
    case "katakana":
      return kanaEntriesForTypes(deckId, kanaTypes);
    case "kanji-n5":
      return KANJI_N5;
    case "vocab-opposites":
      return VOCAB_OPPOSITES;
  }
}

export function getBasicCount(deckId: DeckId): number {
  if (deckId === "kanji-n5") return KANJI_N5.length;
  return kanaPoolCount(deckId, ["basic"]);
}

function isKanaEntry(entry: DeckEntry): entry is KanaEntry {
  return "accepted" in entry;
}

export function isVocabOppositeEntry(entry: DeckEntry): entry is VocabOppositeEntry {
  return "oppositeId" in entry;
}

export function kanaQuestion(
  entry: KanaEntry,
  pool: readonly KanaEntry[],
  choiceCount: number,
  random: () => number = Math.random,
): QuizQuestion {
  const others = pool.filter((candidate) => candidate.id !== entry.id);
  // prefer distractors from the same gojuon row, then same script type, then any
  const sameRow = new Set(others.filter((c) => c.row === entry.row).map((c) => c.id));
  const sameType = new Set(others.filter((c) => c.type === entry.type).map((c) => c.id));
  const tier = (c: KanaEntry) => (sameRow.has(c.id) ? 0 : sameType.has(c.id) ? 1 : 2);
  const distractors = shuffle(others, random)
    .sort((a, b) => tier(a) - tier(b))
    // never offer the correct romaji as a distractor — glyph twins like
    // じ/ぢ ("ji") or じゃ/ぢゃ ("ja") would duplicate the answer option
    .filter((c) => c.romaji !== entry.romaji)
    .filter((c, index, arr) => arr.findIndex((x) => x.romaji === c.romaji) === index)
    .slice(0, choiceCount - 1);
  const options = shuffle([entry.romaji, ...distractors.map((c) => c.romaji)], random);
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

/** Primary reading used as the canonical display/reveal romaji for a kanji:
 *  first kunyomi (most N5 words use kun readings), else first onyomi.
 *  All readings in the dataset are full-word forms, never stems. */
export function kanjiPrimaryReading(entry: KanjiN5Entry): string {
  return (entry.kunyomi[0] ?? entry.onyomi[0])?.romaji ?? "";
}

function uniqueOptions(correct: string, candidates: readonly string[], limit: number): string[] {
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

function kanjiMeaningQuestion(
  entry: KanjiN5Entry,
  pool: readonly KanjiN5Entry[],
  choiceCount: number,
  random: () => number = Math.random,
): QuizQuestion {
  const correct = entry.meaning;
  const sameCategory = shuffle(
    pool
      .filter((c) => c.character !== entry.character && c.category === entry.category)
      .map((c) => c.meaning),
    random,
  );
  const others = shuffle(
    pool
      .filter((c) => c.character !== entry.character && c.category !== entry.category)
      .map((c) => c.meaning),
    random,
  );
  const distractors = uniqueOptions(correct, [...sameCategory, ...others], choiceCount - 1);
  const options = shuffle([correct, ...distractors], random);
  return {
    itemId: entry.character,
    prompt: entry.character,
    promptHint: `Meaning of ${entry.example.word} (${entry.example.reading})`,
    speak: entry.example.word,
    options,
    answerIndex: options.indexOf(correct),
    answerLabel: correct,
    itemLabel: entry.character,
    kind: "meaning",
    revealKana: entry.example.reading,
  };
}

interface ReadingTarget {
  reading: KanjiReading;
  label: string;
}

/** Pick the specific reading a Reading question tests: prefer the reading
 *  used by the example word (labeled with the word), else the first
 *  kunyomi, else the first onyomi. */
function kanjiReadingTarget(entry: KanjiN5Entry): ReadingTarget {
  const exampleKana = entry.example.reading;
  const byExample = [...entry.kunyomi, ...entry.onyomi].find((x) => x.kana === exampleKana);
  if (byExample) {
    // word only — never interpolate the kana reading here; it is the answer
    return { reading: byExample, label: `Reading of ${entry.example.word}` };
  }
  if (entry.kunyomi.length > 0) {
    return { reading: entry.kunyomi[0], label: `Kunyomi of ${entry.character}` };
  }
  return { reading: entry.onyomi[0], label: `Onyomi of ${entry.character}` };
}

function romajiVariantSet(romaji: string): Set<string> {
  return new Set(romajiVariants(romaji));
}

function kanjiReadingQuestion(
  entry: KanjiN5Entry,
  pool: readonly KanjiN5Entry[],
  choiceCount: number,
  random: () => number = Math.random,
): QuizQuestion {
  const { reading: target, label } = kanjiReadingTarget(entry);
  const correct = target.romaji;
  const correctVariants = romajiVariantSet(correct);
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
    .filter((candidate) => {
      if (candidate.value === correct || ownReadings.has(candidate.value)) return false;
      // never offer a romaji variant of the correct answer as a distractor
      for (const variant of romajiVariantSet(candidate.value)) {
        if (correctVariants.has(variant)) return false;
      }
      return true;
    });
  const distractors = uniqueOptions(
    correct,
    shuffle(candidates, random)
      .sort((a, b) => readingCandidateTier(a) - readingCandidateTier(b))
      .map((candidate) => candidate.value),
    choiceCount - 1,
  );
  const options = shuffle([correct, ...distractors], random);
  return {
    itemId: entry.character,
    prompt: entry.character,
    promptHint: label,
    speak: entry.example.word,
    options,
    answerIndex: options.indexOf(correct),
    answerLabel: correct,
    itemLabel: entry.character,
    kind: "reading",
    accepted: [...correctVariants],
    revealKana: target.kana,
  };
}

export function kanjiQuestion(
  entry: KanjiN5Entry,
  pool: readonly KanjiN5Entry[],
  kind: QuestionKind,
  choiceCount: number,
  random: () => number = Math.random,
): QuizQuestion {
  return kind === "reading"
    ? kanjiReadingQuestion(entry, pool, choiceCount, random)
    : kanjiMeaningQuestion(entry, pool, choiceCount, random);
}

function vocabLabel(entry: VocabOppositeEntry): string {
  return `${entry.word} — ${entry.english}`;
}

/** "Find the opposite" question. `pool` must be the FULL vocab dataset so
 *  the partner always resolves and distractors stay plentiful; distractors
 *  never include the entry itself or its true opposite. `japanesePrompt`
 *  alternates JP→JP vs EN→JP per question index. */
export function vocabOppositeQuestion(
  entry: VocabOppositeEntry,
  pool: readonly VocabOppositeEntry[],
  choiceCount: number,
  japanesePrompt: boolean,
  random: () => number = Math.random,
): QuizQuestion {
  const opposite = pool.find((candidate) => candidate.id === entry.oppositeId);
  if (!opposite) throw new Error(`Missing opposite for vocab entry: ${entry.id}`);
  const others = pool.filter(
    (candidate) => candidate.id !== entry.id && candidate.id !== entry.oppositeId,
  );
  const sameCategory = new Set(
    others.filter((c) => c.category === entry.category).map((c) => c.id),
  );
  const tier = (c: VocabOppositeEntry) => (sameCategory.has(c.id) ? 0 : 1);
  const distractors = uniqueOptions(
    vocabLabel(opposite),
    shuffle(others, random)
      .sort((a, b) => tier(a) - tier(b))
      .map(vocabLabel),
    choiceCount - 1,
  );
  const options = shuffle([vocabLabel(opposite), ...distractors], random);
  return {
    itemId: entry.id,
    prompt: japanesePrompt ? entry.word : entry.english,
    promptHint: japanesePrompt
      ? `${entry.english} (${entry.kana} · ${entry.romaji})`
      : VOCAB_OPPOSITE_CATEGORY_LABELS[entry.category],
    speak: entry.word,
    options,
    answerIndex: options.indexOf(vocabLabel(opposite)),
    answerLabel: vocabLabel(opposite),
    itemLabel: entry.word,
    revealKana: `${opposite.kana} · ${opposite.romaji}`,
  };
}

/** Listening challenge: same options/distractors/mastery kind as the
 *  underlying meaning/reading question, but the prompt is audio-only —
 *  the kanji glyph is hidden until the round is reviewed. */
function kanjiListeningQuestion(
  entry: KanjiN5Entry,
  pool: readonly KanjiN5Entry[],
  kind: QuestionKind,
  choiceCount: number,
  random: () => number = Math.random,
): QuizQuestion {
  const base = kanjiQuestion(entry, pool, kind, choiceCount, random);
  return {
    ...base,
    prompt: "🔊",
    promptHint: kind === "reading" ? "Listen — pick the romaji" : "Listen — pick the meaning",
    listen: true,
  };
}

/** Combined mastery level (0 = unseen/weakest … 4 = strongest) used for
 *  weighted ordering: weaker kanji come first, ties stay random. */
export type MasteryLevels = Readonly<Record<string, number>>;

function kanjiLevel(entry: KanjiN5Entry, levels: MasteryLevels | null | undefined): number {
  return levels?.[entry.character] ?? 0;
}

/** Weakest-first ordering: shuffle, then stable-sort by mastery level so
 *  low-level kanji lead and equal levels stay random. Never repeats a kanji
 *  until the pool is exhausted (each entry appears exactly once). */
function kanjiWeightedOrder(
  pool: readonly KanjiN5Entry[],
  levels: MasteryLevels | null | undefined,
  random: () => number,
): KanjiN5Entry[] {
  return shuffle(pool, random).sort((a, b) => kanjiLevel(a, levels) - kanjiLevel(b, levels));
}

function vocabLevel(entry: VocabOppositeEntry, levels: MasteryLevels | null | undefined): number {
  return levels?.[entry.id] ?? 0;
}

function vocabWeightedOrder(
  pool: readonly VocabOppositeEntry[],
  levels: MasteryLevels | null | undefined,
  random: () => number,
): VocabOppositeEntry[] {
  return shuffle(pool, random).sort((a, b) => vocabLevel(a, levels) - vocabLevel(b, levels));
}

export interface BuildQuestionsOptions {
  deckId: DeckId;
  mode: "speedrun" | "survival";
  challenge: KanjiChallenge | null;
  /** kana decks: pool categories to draw from; null/undefined = all */
  kanaTypes?: readonly KanaPoolType[] | null;
  /** restrict the pool to these item ids (kanji characters or kana entry
   *  ids); null/undefined = whole deck pool */
  poolIds?: readonly string[] | null;
  /** kanji question mix; null falls back to `challenge` then "meaning" */
  questionKind?: PackQuizKind | null;
  choiceCount?: 4 | 6;
  /** per-character combined mastery levels for weighted ordering */
  masteryLevels?: MasteryLevels | null;
  /** kanji only: when the pool is restricted (poolIds), cycle it until this
   *  many questions are built so small custom sets still get full rounds */
  targetCount?: number;
  /** listening challenge fallback when questionKind doesn't specify one */
  listenKind?: "meaning" | "reading" | null;
  random?: () => number;
}

/**
 * Build the question list for a round.
 * - speedrun: fixed-size sample (20 kana / 10 kanji) unless poolIds narrows it
 * - survival / pack quizzes: the full eligible pool (round ends at 15 correct,
 *   0 lives, or pool exhaustion)
 * Ordering is weakest-first by mastery so review targets lead.
 */
export function buildQuestions(options: BuildQuestionsOptions): QuizQuestion[] {
  const {
    deckId,
    mode,
    challenge,
    kanaTypes = null,
    poolIds = null,
    questionKind = null,
    choiceCount = 4,
    masteryLevels = null,
    targetCount,
    listenKind = null,
    random = Math.random,
  } = options;

  const idSet = poolIds ? new Set(poolIds) : null;

  if (deckId === "vocab-opposites") {
    const vocabPool = VOCAB_OPPOSITES.filter((entry) => !idSet || idSet.has(entry.id));
    const ordered = vocabWeightedOrder(vocabPool, masteryLevels, random);
    const count = mode === "speedrun" && !idSet ? SPEEDRUN_QUESTION_COUNT[deckId] : ordered.length;
    let selected = ordered.slice(0, count);

    if (targetCount && idSet && ordered.length > 0 && targetCount > selected.length) {
      const cycled: VocabOppositeEntry[] = [...selected];
      while (cycled.length < targetCount) {
        cycled.push(...vocabWeightedOrder(vocabPool, masteryLevels, random));
      }
      selected = cycled
        .slice(0, targetCount)
        .sort((a, b) => vocabLevel(a, masteryLevels) - vocabLevel(b, masteryLevels));
    }

    // distractors always come from the FULL vocab dataset — a restricted
    // pool would leave too few plausible choices and could drop the partner
    const distractorPool = VOCAB_OPPOSITES;
    return selected.map((entry, index) =>
      vocabOppositeQuestion(entry, distractorPool, choiceCount, index % 2 === 0, random),
    );
  }

  if (deckId !== "kanji-n5") {
    let kanaPool = getDeckEntries(deckId, kanaTypes ?? ALL_KANA_TYPES).filter(isKanaEntry);
    if (idSet) kanaPool = kanaPool.filter((entry) => idSet.has(entry.id));
    const shuffled = shuffle(kanaPool, random);
    const count = mode === "speedrun" && !idSet ? SPEEDRUN_QUESTION_COUNT[deckId] : shuffled.length;
    return shuffled
      .slice(0, count)
      .map((entry) => kanaQuestion(entry, kanaPool, choiceCount, random));
  }

  let kanjiPool = [...(getDeckEntries(deckId) as readonly KanjiN5Entry[])];
  if (idSet) kanjiPool = kanjiPool.filter((entry) => idSet.has(entry.character));
  const ordered = kanjiWeightedOrder(kanjiPool, masteryLevels, random);
  const count = mode === "speedrun" && !idSet ? SPEEDRUN_QUESTION_COUNT[deckId] : ordered.length;
  let selected = ordered.slice(0, count);

  // restricted pools (custom sets): cycle the weakest-first order until the
  // target count, re-shuffling ties each cycle, then re-sort by level so
  // weak kanji still lead the round
  if (targetCount && idSet && ordered.length > 0 && targetCount > selected.length) {
    const cycled: KanjiN5Entry[] = [...selected];
    while (cycled.length < targetCount) {
      cycled.push(...kanjiWeightedOrder(kanjiPool, masteryLevels, random));
    }
    selected = cycled
      .slice(0, targetCount)
      .sort((a, b) => kanjiLevel(a, masteryLevels) - kanjiLevel(b, masteryLevels));
  }

  // distractors always come from the FULL kanji dataset — a restricted pool
  // would leave tiny sets with too few (or zero) plausible choices
  const distractorPool = getDeckEntries(deckId) as readonly KanjiN5Entry[];

  if (challenge === "listening") {
    // questionKind (pack/custom/survival overrides) wins; "mixed" alternates;
    // otherwise the deck-level listenKind chooses meaning vs romaji options
    const fallback: QuestionKind =
      questionKind === "reading" || questionKind === "meaning"
        ? questionKind
        : (listenKind ?? "meaning");
    return selected.map((entry, index) => {
      const kind: QuestionKind =
        questionKind === "mixed" ? (index % 2 === 0 ? "meaning" : "reading") : fallback;
      return kanjiListeningQuestion(entry, distractorPool, kind, choiceCount, random);
    });
  }

  const baseKind: QuestionKind =
    questionKind === "mixed" ? "meaning" : (questionKind ?? challenge ?? "meaning");

  return selected.map((entry, index) => {
    const kind: QuestionKind =
      questionKind === "mixed" ? (index % 2 === 0 ? "meaning" : "reading") : baseKind;
    return kanjiQuestion(entry, distractorPool, kind, choiceCount, random);
  });
}
