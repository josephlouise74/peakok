import { describe, expect, it } from "vitest";
import {
  emptyKanaMastery,
  emptyKanjiMastery,
  getKanaMastery,
  getKanjiMastery,
  isKanjiMastered,
  kanjiCombinedLevel,
  kanjiMasteryProgress,
  MASTERY_MAX_LEVEL,
  MASTERED_LEVEL,
  masteryLevelMap,
  recordKanaAnswer,
  recordKanjiAnswer,
  REVIEW_WINDOW_MS,
  vocabMasteryLevelMap,
  weakKanaIds,
  weakKanjiIds,
  weakVocabOppositeIds,
} from "./mastery";
import { KANJI_N5 } from "../data/kanjiN5";
import { HIRAGANA_ENTRIES } from "../data/hiragana";
import { VOCAB_OPPOSITES } from "../data/vocabOpposites";

const NOW = 1_000_000_000;

describe("recordKanaAnswer", () => {
  it("increments level on correct answers up to the cap", () => {
    let record = recordKanaAnswer(undefined, true, NOW);
    record = recordKanaAnswer(record, true, NOW + 1);
    expect(record.level).toBe(2);
    // 4 more correct answers → capped at MASTERY_MAX_LEVEL
    for (let i = 0; i < MASTERY_MAX_LEVEL + 2; i++) {
      record = recordKanaAnswer(record, true, NOW + 2 + i);
    }
    expect(record.level).toBe(MASTERY_MAX_LEVEL);
    expect(record.correct).toBe(MASTERY_MAX_LEVEL + 4);
    expect(record.lastSeen).toBe(NOW + 2 + MASTERY_MAX_LEVEL + 1);
  });

  it("drops to level 1 on wrong answer when previously answered", () => {
    const answered = recordKanaAnswer(undefined, true, NOW);
    const missed = recordKanaAnswer(answered, false, NOW + 1);
    expect(missed.level).toBe(1);
    expect(missed.wrong).toBe(1);
    expect(missed.correct).toBe(1);
  });

  it("stays at level 0 on wrong answer with no prior answers", () => {
    const missed = recordKanaAnswer(undefined, false, NOW);
    expect(missed.level).toBe(0);
    expect(missed.wrong).toBe(1);
  });
});

describe("recordKanjiAnswer", () => {
  it("tracks meaning and reading kinds independently", () => {
    let record = recordKanjiAnswer(undefined, "meaning", true, NOW);
    record = recordKanjiAnswer(record, "reading", true, NOW + 1);
    expect(record.meaning.level).toBe(1);
    expect(record.reading.level).toBe(1);
    expect(record.meaning.correct).toBe(1);
    expect(record.reading.correct).toBe(1);
  });

  it("wrong answer only resets the answered kind", () => {
    let record = recordKanjiAnswer(undefined, "meaning", true, NOW);
    record = recordKanjiAnswer(record, "reading", true, NOW + 1);
    record = recordKanjiAnswer(record, "reading", true, NOW + 2);
    record = recordKanjiAnswer(record, "reading", false, NOW + 3);
    expect(record.reading.level).toBe(1);
    expect(record.meaning.level).toBe(1);
    expect(record.reading.wrong).toBe(1);
  });

  it("preserves the other kind's record", () => {
    let record = recordKanjiAnswer(undefined, "meaning", true, NOW);
    record = recordKanjiAnswer(record, "meaning", true, NOW + 1);
    record = recordKanjiAnswer(record, "reading", false, NOW + 2);
    expect(record.meaning.level).toBe(2);
    expect(record.reading.level).toBe(0);
  });
});

describe("kanji mastery helpers", () => {
  it("combined level is the weaker of the two kinds", () => {
    expect(kanjiCombinedLevel(undefined)).toBe(0);
    // meaning answered once, reading never → combined is 0
    const meaningOnly = recordKanjiAnswer(undefined, "meaning", true, NOW);
    expect(kanjiCombinedLevel(meaningOnly)).toBe(0);
    // both kinds answered once → combined is 1
    const both = recordKanjiAnswer(meaningOnly, "reading", true, NOW);
    expect(kanjiCombinedLevel(both)).toBe(1);
    expect(isKanjiMastered(both)).toBe(false);
  });

  it("a kanji is mastered when both kinds reach MASTERED_LEVEL", () => {
    let record = emptyKanjiMastery();
    for (let i = 0; i < MASTERED_LEVEL; i++) {
      record = recordKanjiAnswer(record, "meaning", true, NOW + i);
      record = recordKanjiAnswer(record, "reading", true, NOW + i);
    }
    expect(record.meaning.level).toBe(MASTERED_LEVEL);
    expect(record.reading.level).toBe(MASTERED_LEVEL);
    expect(isKanjiMastered(record)).toBe(true);
    expect(kanjiMasteryProgress(record)).toBe(1);
  });

  it("mastery progress gives partial credit", () => {
    const half = recordKanjiAnswer(undefined, "meaning", true, NOW);
    // meaning=1, reading=0 → (1+0)/6
    expect(kanjiMasteryProgress(half)).toBeCloseTo(1 / 6);
    expect(kanjiMasteryProgress(undefined)).toBe(0);
  });
});

describe("getters", () => {
  it("return empty mastery for missing entries", () => {
    expect(getKanaMastery(undefined, "x")).toEqual(emptyKanaMastery());
    expect(getKanjiMastery(undefined, "x")).toEqual(emptyKanjiMastery());
    expect(getKanaMastery({}, "x").level).toBe(0);
  });
});

describe("masteryLevelMap / vocabMasteryLevelMap", () => {
  it("covers every kanji in the dataset", () => {
    const map = masteryLevelMap(undefined);
    expect(Object.keys(map)).toHaveLength(KANJI_N5.length);
    expect(map[KANJI_N5[0].character]).toBe(0);
  });

  it("reflects recorded levels", () => {
    const character = KANJI_N5[0].character;
    let record = recordKanjiAnswer(undefined, "meaning", true, NOW);
    record = recordKanjiAnswer(record, "reading", true, NOW);
    expect(masteryLevelMap({ [character]: record })[character]).toBe(1);
  });

  it("vocab map covers every vocab entry", () => {
    const map = vocabMasteryLevelMap(undefined);
    expect(Object.keys(map)).toHaveLength(VOCAB_OPPOSITES.length);
  });
});

describe("weak*Ids review pools", () => {
  it("weakKanjiIds includes low-level answered kanji", () => {
    const character = KANJI_N5[0].character;
    const record = recordKanjiAnswer(undefined, "meaning", true, NOW);
    const ids = weakKanjiIds({ [character]: record }, NOW);
    expect(ids).toContain(character);
  });

  it("weakKanjiIds excludes unanswered kanji", () => {
    const character = KANJI_N5[0].character;
    expect(weakKanjiIds({ [character]: emptyKanjiMastery() }, NOW)).not.toContain(character);
    expect(weakKanjiIds(undefined, NOW)).toEqual([]);
  });

  it("weakKanjiIds flags recent wrong answers inside the window", () => {
    const character = KANJI_N5[0].character;
    const wrong = recordKanjiAnswer(undefined, "meaning", false, NOW);
    expect(weakKanjiIds({ [character]: wrong }, NOW)).toContain(character);
    // outside the review window a single wrong answer still counts via low level
    expect(weakKanjiIds({ [character]: wrong }, NOW + REVIEW_WINDOW_MS + 1)).toContain(character);
  });

  it("weakKanaIds only covers quiz-enabled kana entries", () => {
    const quizEntry = HIRAGANA_ENTRIES.find((e) => e.quiz);
    expect(quizEntry).toBeDefined();
    const record = recordKanaAnswer(undefined, true, NOW);
    expect(weakKanaIds({ [quizEntry!.id]: record }, NOW)).toContain(quizEntry!.id);
  });

  it("weakVocabOppositeIds flags low-level vocab", () => {
    const entry = VOCAB_OPPOSITES[0];
    const record = recordKanaAnswer(undefined, true, NOW);
    expect(weakVocabOppositeIds({ [entry.id]: record }, NOW)).toContain(entry.id);
    expect(weakVocabOppositeIds(undefined, NOW)).toEqual([]);
  });
});
