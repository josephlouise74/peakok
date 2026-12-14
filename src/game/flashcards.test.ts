import { describe, expect, it } from "vitest";
import {
  buildFlashcardQuestions,
  checkRecallText,
  kanjiMeaningAccepted,
  kanjiReadingAccepted,
  kanaAccepted,
  normalizeRecallText,
  orderRecallPool,
  recallTextKind,
  resolveFlashcardPool,
  vocabAccepted,
  type FlashcardContext,
  type FlashcardPoolEntry,
} from "./flashcards";
import { HIRAGANA_ENTRIES } from "../data/hiragana";
import { KANJI_N5 } from "../data/kanjiN5";
import { VOCAB_OPPOSITES } from "../data/vocabOpposites";
import { recordKanaAnswer } from "./mastery";
import type { FlashcardConfig, QuizQuestion } from "../types";

const NOW = 1_700_000_000_000;

function ctx(overrides: Partial<FlashcardContext> = {}): FlashcardContext {
  return {
    includeDakuten: true,
    kanjiMastery: {},
    kanaMastery: {},
    vocabMastery: {},
    seenCorrect: { hiragana: [], katakana: [], "kanji-n5": [], "vocab-opposites": [] },
    customSets: [],
    customSelection: [],
    now: NOW,
    ...overrides,
  };
}

function config(overrides: Partial<FlashcardConfig> = {}): FlashcardConfig {
  return {
    deckId: "hiragana",
    poolFilter: "all",
    customSetId: null,
    questionKind: null,
    challengeMode: "flip",
    sessionSize: "all",
    autoSpeak: true,
    ...overrides,
  };
}

describe("normalizeRecallText", () => {
  it("lowercases, trims and collapses non-alphanumerics", () => {
    expect(normalizeRecallText("  Hello,  World! ")).toBe("hello world");
    expect(normalizeRecallText("konnichiwa")).toBe("konnichiwa");
    expect(normalizeRecallText("---")).toBe("");
  });
});

describe("accepted-answer sets", () => {
  it("kanaAccepted includes romaji and its variants", () => {
    const entry = HIRAGANA_ENTRIES.find((e) => e.quiz)!;
    const accepted = kanaAccepted(entry);
    expect(accepted).toContain(normalizeRecallText(entry.romaji));
  });

  it("kanjiMeaningAccepted splits on ; and , and enforces min length", () => {
    const entry = KANJI_N5.find((e) => e.meaning.includes(";"))!;
    const accepted = kanjiMeaningAccepted(entry);
    expect(accepted.length).toBeGreaterThan(0);
    for (const value of accepted) {
      expect(value).toBe(normalizeRecallText(value));
    }
  });

  it("kanjiReadingAccepted expands onyomi and kunyomi", () => {
    const entry = KANJI_N5[0];
    const accepted = kanjiReadingAccepted(entry);
    expect(accepted.length).toBeGreaterThan(0);
  });

  it("vocabAccepted covers romaji and english", () => {
    const entry = VOCAB_OPPOSITES[0];
    const accepted = vocabAccepted(entry);
    expect(accepted).toContain(normalizeRecallText(entry.romaji));
    expect(accepted).toContain(normalizeRecallText(entry.english));
  });
});

describe("resolveFlashcardPool", () => {
  it("all filter returns every quiz kana entry for a single deck", () => {
    const pool = resolveFlashcardPool(config(), ctx());
    const expected = HIRAGANA_ENTRIES.filter((e) => e.quiz).length;
    expect(pool).toHaveLength(expected);
    expect(pool.every((p) => p.deckId === "hiragana")).toBe(true);
  });

  it("mixed deck combines all four decks", () => {
    const pool = resolveFlashcardPool(config({ deckId: "mixed" }), ctx());
    const decks = new Set(pool.map((p) => p.deckId));
    expect(decks).toEqual(new Set(["hiragana", "katakana", "kanji-n5", "vocab-opposites"]));
  });

  it("unmastered filter excludes mastered kana", () => {
    const masteredId = HIRAGANA_ENTRIES.find((e) => e.quiz)!.id;
    let record = recordKanaAnswer(undefined, true, NOW);
    for (let i = 0; i < 4; i++) record = recordKanaAnswer(record, true, NOW + i);
    const pool = resolveFlashcardPool(
      config({ poolFilter: "unmastered" }),
      ctx({ kanaMastery: { [masteredId]: record } }),
    );
    expect(pool.some((p) => (p.entry as { id: string }).id === masteredId)).toBe(false);
  });

  it("weak filter excludes seen-and-strong kana", () => {
    const entry = HIRAGANA_ENTRIES.find((e) => e.quiz)!;
    // mark seen correct and highly mastered → not weak
    let record = recordKanaAnswer(undefined, true, NOW);
    for (let i = 0; i < 4; i++) record = recordKanaAnswer(record, true, NOW + i);
    const pool = resolveFlashcardPool(
      config({ poolFilter: "weak" }),
      ctx({
        kanaMastery: { [entry.id]: record },
        seenCorrect: { hiragana: [entry.id], katakana: [], "kanji-n5": [], "vocab-opposites": [] },
      }),
    );
    expect(pool.some((p) => (p.entry as { id: string }).id === entry.id)).toBe(false);
    // but the same entry is weak when never seen
    const pool2 = resolveFlashcardPool(config({ poolFilter: "weak" }), ctx());
    expect(pool2.some((p) => (p.entry as { id: string }).id === entry.id)).toBe(true);
  });

  it("kanji custom filter restricts to selected characters", () => {
    const chars = [KANJI_N5[0].character, KANJI_N5[1].character];
    const pool = resolveFlashcardPool(
      config({ deckId: "kanji-n5", poolFilter: "custom" }),
      ctx({ customSelection: chars }),
    );
    expect(pool).toHaveLength(2);
    expect(pool.map((p) => (p.entry as { character: string }).character).sort()).toEqual(
      [...chars].sort(),
    );
  });

  it("custom filter on vocab returns nothing", () => {
    const pool = resolveFlashcardPool(
      config({ deckId: "vocab-opposites", poolFilter: "custom" }),
      ctx({ customSelection: [KANJI_N5[0].character] }),
    );
    expect(pool).toEqual([]);
  });
});

describe("orderRecallPool", () => {
  function kanjiPoolEntry(character: string): FlashcardPoolEntry {
    const entry = KANJI_N5.find((e) => e.character === character)!;
    return { deckId: "kanji-n5", entry };
  }

  it("returns a permutation of the pool for sessionSize 'all'", () => {
    const pool = [
      kanjiPoolEntry(KANJI_N5[0].character),
      kanjiPoolEntry(KANJI_N5[1].character),
      kanjiPoolEntry(KANJI_N5[2].character),
    ];
    const ordered = orderRecallPool(pool, ctx(), "all");
    expect(ordered).toHaveLength(pool.length);
    const key = (p: FlashcardPoolEntry) =>
      "character" in p.entry ? p.entry.character : p.entry.id;
    expect(ordered.map(key).sort()).toEqual(pool.map(key).sort());
  });

  it("caps the session at the requested size", () => {
    const pool = KANJI_N5.slice(0, 30).map((e) => ({
      deckId: "kanji-n5" as const,
      entry: e,
    }));
    const ordered = orderRecallPool(pool, ctx(), 10);
    expect(ordered.length).toBeLessThanOrEqual(10);
    expect(ordered.length).toBeGreaterThan(0);
  });

  it("returns empty for an empty pool", () => {
    expect(orderRecallPool([], ctx(), "all")).toEqual([]);
  });

  it("cycles small pools to fill the session size", () => {
    const pool = [kanjiPoolEntry(KANJI_N5[0].character), kanjiPoolEntry(KANJI_N5[1].character)];
    const ordered = orderRecallPool(pool, ctx(), 10);
    expect(ordered).toHaveLength(10);
    expect(ordered.every((p) => pool.includes(p))).toBe(true);
  });
});

describe("buildFlashcardQuestions", () => {
  it("builds self-graded cards with back-face data", () => {
    const pool = resolveFlashcardPool(config(), ctx());
    const questions = buildFlashcardQuestions(pool, config({ sessionSize: 10 }), ctx());
    expect(questions).toHaveLength(10);
    for (const question of questions) {
      expect(question.card).toBeDefined();
      expect(question.options).toEqual([]);
      expect(question.answerIndex).toBe(-1);
      expect(question.originDeckId).toBe("hiragana");
    }
  });

  it("kanji cards alternate meaning/reading kinds in mixed mode", () => {
    const chars = [KANJI_N5[0].character, KANJI_N5[1].character, KANJI_N5[2].character];
    const pool: FlashcardPoolEntry[] = chars.map((character) => ({
      deckId: "kanji-n5",
      entry: KANJI_N5.find((e) => e.character === character)!,
    }));
    const questions = buildFlashcardQuestions(pool, config({ deckId: "kanji-n5" }), ctx());
    expect(questions.map((q) => q.kind)).toEqual(["meaning", "reading", "meaning"]);
  });

  it("type challenge adds freeTextAccepted to kana cards", () => {
    const pool = resolveFlashcardPool(config(), ctx());
    const questions = buildFlashcardQuestions(
      pool,
      config({ challengeMode: "type", sessionSize: 10 }),
      ctx(),
    );
    for (const question of questions) {
      expect(question.freeTextAccepted?.length).toBeGreaterThan(0);
      expect(question.typePrompt).toBe("Type the romaji");
    }
  });

  it("type challenge with questionKind=reading only accepts readings", () => {
    const pool = resolveFlashcardPool(config({ deckId: "kanji-n5" }), ctx());
    const questions = buildFlashcardQuestions(
      pool,
      config({
        deckId: "kanji-n5",
        challengeMode: "type",
        questionKind: "reading",
        sessionSize: 10,
      }),
      ctx(),
    );
    for (const question of questions) {
      expect(question.typePrompt).toBe("Type the reading (romaji)");
      expect(question.freeTextReadingAccepted?.length).toBeGreaterThan(0);
    }
  });
});

describe("checkRecallText / recallTextKind", () => {
  function typeQuestion(deckId: FlashcardConfig["deckId"]): QuizQuestion {
    const pool = resolveFlashcardPool(config({ deckId }), ctx());
    return buildFlashcardQuestions(
      pool,
      config({ deckId, challengeMode: "type", sessionSize: 10 }),
      ctx(),
    )[0];
  }

  it("accepts a canonical answer and rejects wrong input", () => {
    const question = typeQuestion("hiragana");
    expect(checkRecallText(question, question.freeTextCanonical!)).toBe(true);
    expect(checkRecallText(question, "definitely-wrong")).toBe(false);
    expect(checkRecallText(question, "   ")).toBe(false);
  });

  it("returns false for questions without accepted sets", () => {
    const pool = resolveFlashcardPool(config(), ctx());
    const flip = buildFlashcardQuestions(pool, config({ sessionSize: 10 }), ctx())[0];
    expect(checkRecallText(flip, "anything")).toBe(false);
  });

  it("recallTextKind prefers the reading subset on kanji mixed cards", () => {
    const pool = resolveFlashcardPool(config({ deckId: "kanji-n5" }), ctx());
    const question = buildFlashcardQuestions(
      pool,
      config({ deckId: "kanji-n5", challengeMode: "type", sessionSize: 10 }),
      ctx(),
    ).find((q) => q.freeTextReadingAccepted && q.freeTextReadingAccepted.length > 0)!;
    const reading = question.freeTextReadingAccepted![0];
    expect(recallTextKind(question, reading)).toBe("reading");
    expect(recallTextKind(question, "zzz-not-an-answer")).toBe(question.kind);
  });
});
