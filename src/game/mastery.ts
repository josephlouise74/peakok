import { KANJI_N5 } from "../data/kanjiN5";
import { HIRAGANA_ENTRIES } from "../data/hiragana";
import { KATAKANA_ENTRIES } from "../data/katakana";
import { VOCAB_OPPOSITES } from "../data/vocabOpposites";
import type {
  KanaItemMastery,
  KanjiItemMastery,
  KanjiKindMastery,
  QuestionKind,
} from "../types";

export const MASTERY_MAX_LEVEL = 4;
/** a kanji counts as mastered for pack progress when BOTH kinds reach this */
export const MASTERED_LEVEL = 3;
/** wrong answers stay "due for review" for this many days */
export const REVIEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function emptyKindMastery(): KanjiKindMastery {
  return { level: 0, correct: 0, wrong: 0, lastSeen: 0 };
}

export function emptyKanjiMastery(): KanjiItemMastery {
  return { meaning: emptyKindMastery(), reading: emptyKindMastery() };
}

export function emptyKanaMastery(): KanaItemMastery {
  return { level: 0, correct: 0, wrong: 0, lastSeen: 0 };
}

/** Record one kana (romaji recall) answer. Same level semantics as
 *  recordKanjiAnswer: correct → +1 up to MASTERY_MAX_LEVEL; wrong → drops
 *  to 1 when the item has prior answers, stays 0 otherwise. */
export function recordKanaAnswer(
  record: KanaItemMastery | undefined,
  correct: boolean,
  now: number,
): KanaItemMastery {
  const prev = record ?? emptyKanaMastery();
  const hadPriorAnswers = prev.correct + prev.wrong > 0;
  return {
    level: correct
      ? Math.min(MASTERY_MAX_LEVEL, prev.level + 1)
      : hadPriorAnswers
        ? 1
        : 0,
    correct: prev.correct + (correct ? 1 : 0),
    wrong: prev.wrong + (correct ? 0 : 1),
    lastSeen: now,
  };
}

export function getKanaMastery(
  map: Readonly<Record<string, KanaItemMastery>> | undefined,
  id: string,
): KanaItemMastery {
  return map?.[id] ?? emptyKanaMastery();
}

export function getKanjiMastery(
  map: Readonly<Record<string, KanjiItemMastery>> | undefined,
  character: string,
): KanjiItemMastery {
  return map?.[character] ?? emptyKanjiMastery();
}

/** Record one answer. Wrong → level drops to 1 (stays 0 if never answered
 *  before); correct → level +1 up to MASTERY_MAX_LEVEL. */
export function recordKanjiAnswer(
  record: KanjiItemMastery | undefined,
  kind: QuestionKind,
  correct: boolean,
  now: number,
): KanjiItemMastery {
  const base = record ?? emptyKanjiMastery();
  const prev = base[kind];
  const hadPriorAnswers = prev.correct + prev.wrong > 0;
  const next: KanjiKindMastery = {
    level: correct
      ? Math.min(MASTERY_MAX_LEVEL, prev.level + 1)
      : hadPriorAnswers
        ? 1
        : 0,
    correct: prev.correct + (correct ? 1 : 0),
    wrong: prev.wrong + (correct ? 0 : 1),
    lastSeen: now,
  };
  return { ...base, [kind]: next };
}

/** Combined level for ordering/weakness: the weaker of the two kinds so a
 *  kanji strong in meaning but weak in reading still gets reviewed. */
export function kanjiCombinedLevel(record: KanjiItemMastery | undefined): number {
  if (!record) return 0;
  return Math.min(record.meaning.level, record.reading.level);
}

export function isKanjiMastered(record: KanjiItemMastery | undefined): boolean {
  return kanjiCombinedLevel(record) >= MASTERED_LEVEL;
}

/** 0–1 progress toward mastery across both kinds — partial credit so a
 *  kanji strong in only one kind still shows advancement on progress bars. */
export function kanjiMasteryProgress(record: KanjiItemMastery | undefined): number {
  if (!record) return 0;
  return Math.min(1, (record.meaning.level + record.reading.level) / (2 * MASTERED_LEVEL));
}

/** Flat character → combined level map used for weighted question ordering
 *  and pack progress snapshots. Covers every kanji in the dataset. */
export function masteryLevelMap(
  map: Readonly<Record<string, KanjiItemMastery>> | undefined,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const entry of KANJI_N5) {
    out[entry.character] = kanjiCombinedLevel(map?.[entry.character]);
  }
  return out;
}

/** Kanji due for review: recent mistakes or low combined level after
 *  having been answered at least once. */
export function weakKanjiIds(
  map: Readonly<Record<string, KanjiItemMastery>> | undefined,
  now: number = Date.now(),
): string[] {
  const ids: string[] = [];
  for (const entry of KANJI_N5) {
    const record = map?.[entry.character];
    if (!record) continue;
    const answered = record.meaning.correct + record.meaning.wrong + record.reading.correct + record.reading.wrong;
    if (answered === 0) continue;
    const recentWrong =
      (record.meaning.wrong > 0 && now - record.meaning.lastSeen < REVIEW_WINDOW_MS) ||
      (record.reading.wrong > 0 && now - record.reading.lastSeen < REVIEW_WINDOW_MS);
    const lowLevel = kanjiCombinedLevel(record) <= 1;
    if (recentWrong || lowLevel) ids.push(entry.character);
  }
  return ids;
}

/** Kana ids due for review: answered at least once and still low-level, or
 *  a recent wrong answer inside the review window. Mirrors weakKanjiIds. */
export function weakKanaIds(
  map: Readonly<Record<string, KanaItemMastery>> | undefined,
  now: number = Date.now(),
): string[] {
  const ids: string[] = [];
  const entries = [...HIRAGANA_ENTRIES, ...KATAKANA_ENTRIES].filter((e) => e.quiz);
  for (const entry of entries) {
    const record = map?.[entry.id];
    if (!record) continue;
    const answered = record.correct + record.wrong;
    if (answered === 0) continue;
    const recentWrong = record.wrong > 0 && now - record.lastSeen < REVIEW_WINDOW_MS;
    if (recentWrong || record.level <= 1) ids.push(entry.id);
  }
  return ids;
}

/** Vocab-opposite ids due for review. Mirrors weakKanaIds over the vocab
 *  dataset. */
export function weakVocabOppositeIds(
  map: Readonly<Record<string, KanaItemMastery>> | undefined,
  now: number = Date.now(),
): string[] {
  const ids: string[] = [];
  for (const entry of VOCAB_OPPOSITES) {
    const record = map?.[entry.id];
    if (!record) continue;
    const answered = record.correct + record.wrong;
    if (answered === 0) continue;
    const recentWrong = record.wrong > 0 && now - record.lastSeen < REVIEW_WINDOW_MS;
    if (recentWrong || record.level <= 1) ids.push(entry.id);
  }
  return ids;
}

/** Flat vocab entry id → level map for weighted question ordering. */
export function vocabMasteryLevelMap(
  map: Readonly<Record<string, KanaItemMastery>> | undefined,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const entry of VOCAB_OPPOSITES) {
    out[entry.id] = map?.[entry.id]?.level ?? 0;
  }
  return out;
}
