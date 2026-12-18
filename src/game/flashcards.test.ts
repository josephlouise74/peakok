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
import { recordReview } from "./srs";
import { ALL_KANA_TYPES } from "../data/decks";
import type { FlashcardConfig, QuizQuestion } from "../types";

const NOW = 1_700_000_000_000;

function ctx(overrides: Partial<FlashcardContext> = {}): FlashcardContext {
  return {
    kanaTypes: ALL_KANA_TYPES,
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
    direction: "standard",
    sessionSize: "all",
    autoSpeak: true,
    itemIds: null,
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

  it("due filter returns only items with a due review record", () => {
    const entry = HIRAGANA_ENTRIES.find((e) => e.quiz)!;
    const other = HIRAGANA_ENTRIES.find((e) => e.quiz && e.id !== entry.id)!;
    const reviewSchedule = {
      [`hiragana:${entry.id}`]: recordReview(undefined, true, NOW - 2 * 24 * 60 * 60 * 1000),
      // `other` has a record but it is not due yet
      [`hiragana:${other.id}`]: recordReview(undefined, true, NOW),
    };
    const pool = resolveFlashcardPool(
      config({ poolFilter: "due" }),
      ctx({ reviewSchedule, now: NOW }),
    );
    expect(pool.map((p) => (p.entry as { id: string }).id)).toEqual([entry.id]);
  });

  it("due filter is empty when nothing has been reviewed", () => {
    const pool = resolveFlashcardPool(config({ poolFilter: "due" }), ctx());
    expect(pool).toEqual([]);
  });

  it("due filter matches objective-suffixed review keys", () => {
    const entry = HIRAGANA_ENTRIES.find((e) => e.quiz)!;
    const reviewSchedule = {
      // per-objective key: only the "recognition" skill is due
      [`hiragana:${entry.id}:recognition`]: recordReview(
        undefined,
        true,
        NOW - 2 * 24 * 60 * 60 * 1000,
      ),
    };
    const pool = resolveFlashcardPool(
      config({ poolFilter: "due" }),
      ctx({ reviewSchedule, now: NOW }),
    );
    expect(pool.map((p) => (p.entry as { id: string }).id)).toEqual([entry.id]);
  });

  it("itemIds restricts the round to the missed cards", () => {
    const ids = [HIRAGANA_ENTRIES[0].id, HIRAGANA_ENTRIES[1].id];
    const pool = resolveFlashcardPool(config({ itemIds: ids }), ctx());
    expect(pool).toHaveLength(2);
    expect(pool.every((p) => ids.includes((p.entry as { id: string }).id))).toBe(true);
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

  it("reverse direction flips kana cards to romaji → kana", () => {
    const pool = resolveFlashcardPool(config(), ctx());
    const questions = buildFlashcardQuestions(
      pool,
      config({ direction: "reverse", sessionSize: 10 }),
      ctx(),
    );
    // \p{Script=…} covers the full kana blocks incl. extended sounds like ゔ
    // (U+3094) that sit outside the [ぁ-ん] range
    for (const question of questions) {
      expect(question.prompt).not.toMatch(/[\p{Script=Hiragana}\p{Script=Katakana}]/u);
      expect(question.answerLabel).toMatch(/[\p{Script=Hiragana}\p{Script=Katakana}]/u);
      expect(question.card?.answerGlyph).toBe(question.answerLabel);
    }
  });

  it("reverse direction asks kanji meaning/reading → character", () => {
    const pool = resolveFlashcardPool(config({ deckId: "kanji-n5" }), ctx());
    const questions = buildFlashcardQuestions(
      pool,
      config({ deckId: "kanji-n5", direction: "reverse", sessionSize: 10 }),
      ctx(),
    );
    for (const question of questions) {
      expect(question.prompt).not.toBe(question.itemId);
      expect(question.answerLabel).toBe(question.itemId);
      expect(question.card?.answerGlyph).toBe(question.itemId);
    }
  });

  it("type challenge ignores reverse direction", () => {
    const pool = resolveFlashcardPool(config(), ctx());
    const questions = buildFlashcardQuestions(
      pool,
      config({ direction: "reverse", challengeMode: "type", sessionSize: 10 }),
      ctx(),
    );
    for (const question of questions) {
      expect(question.prompt).toMatch(/[\p{Script=Hiragana}\p{Script=Katakana}]/u);
      expect(question.card?.answerGlyph).toBeUndefined();
    }
  });

  it("cards carry a stable SRS objective per direction and kind", () => {
    const kanaPool = resolveFlashcardPool(config(), ctx());
    const [std] = buildFlashcardQuestions(kanaPool, config({ sessionSize: 10 }), ctx());
    expect(std.objective).toBe("recognition");
    const [rev] = buildFlashcardQuestions(
      kanaPool,
      config({ direction: "reverse", sessionSize: 10 }),
      ctx(),
    );
    expect(rev.objective).toBe("production");

    const kanjiPool = resolveFlashcardPool(config({ deckId: "kanji-n5" }), ctx());
    const kanjiQuestions = buildFlashcardQuestions(
      kanjiPool,
      config({
        deckId: "kanji-n5",
        questionKind: "meaning",
        sessionSize: 10,
      }),
      ctx(),
    );
    expect(kanjiQuestions.every((q) => q.objective === "meaning")).toBe(true);
    const kanjiRev = buildFlashcardQuestions(
      kanjiPool,
      config({
        deckId: "kanji-n5",
        questionKind: "reading",
        direction: "reverse",
        sessionSize: 10,
      }),
      ctx(),
    );
    expect(kanjiRev.every((q) => q.objective === "production-reading")).toBe(true);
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

describe("objective-aware due filtering", () => {
  const kanji = KANJI_N5[0];
  const day = 24 * 60 * 60 * 1000;
  const dueRecord = () => recordReview(undefined, true, NOW - 2 * day);
  const kana = HIRAGANA_ENTRIES.find((e) => e.quiz)!;

  it("a due meaning card cannot become a non-due reading card", () => {
    const reviewSchedule = { [`kanji-n5:${kanji.character}:meaning`]: dueRecord() };
    const c = ctx({ reviewSchedule, now: NOW });
    const cfg = config({ deckId: "kanji-n5", poolFilter: "due" });
    const pool = resolveFlashcardPool(cfg, c);
    expect(pool).toHaveLength(1);
    const [question] = buildFlashcardQuestions(pool, cfg, c);
    expect(question.objective).toBe("meaning");
    expect(question.kind).toBe("meaning");
  });

  it("a due reading record does not leak into reverse production cards", () => {
    const reviewSchedule = { [`kanji-n5:${kanji.character}:reading`]: dueRecord() };
    const c = ctx({ reviewSchedule, now: NOW });
    // reverse direction can only produce production-* objectives → not eligible
    const pool = resolveFlashcardPool(
      config({ deckId: "kanji-n5", poolFilter: "due", direction: "reverse" }),
      c,
    );
    expect(pool).toEqual([]);
    // mixed direction can produce "reading" → the built card must be that skill
    const cfg = config({ deckId: "kanji-n5", poolFilter: "due", direction: "mixed" });
    const mixedPool = resolveFlashcardPool(cfg, c);
    expect(mixedPool).toHaveLength(1);
    const [question] = buildFlashcardQuestions(mixedPool, cfg, c);
    expect(question.objective).toBe("reading");
    expect(question.prompt).toBe(kanji.character); // standard direction, not reverse
  });

  it("a production record does not make a standard-only config due", () => {
    const reviewSchedule = {
      [`kanji-n5:${kanji.character}:production-meaning`]: dueRecord(),
    };
    const pool = resolveFlashcardPool(
      config({ deckId: "kanji-n5", poolFilter: "due", direction: "standard" }),
      ctx({ reviewSchedule, now: NOW }),
    );
    expect(pool).toEqual([]);
  });

  it("multiple due objectives for one item stay independent", () => {
    const reviewSchedule = {
      [`kanji-n5:${kanji.character}:meaning`]: dueRecord(),
      [`kanji-n5:${kanji.character}:reading`]: dueRecord(),
    };
    const c = ctx({ reviewSchedule, now: NOW });
    const cfg = config({ deckId: "kanji-n5", poolFilter: "due", direction: "standard" });
    const pool = resolveFlashcardPool(cfg, c);
    expect(pool).toHaveLength(1); // one card per item per session
    const [question] = buildFlashcardQuestions(pool, cfg, c);
    expect(["meaning", "reading"]).toContain(question.objective);
  });

  it("kana mixed direction builds only the due direction", () => {
    const reviewSchedule = { [`hiragana:${kana.id}:production`]: dueRecord() };
    const c = ctx({ reviewSchedule, now: NOW });
    // standard-only config cannot produce "production" → not due
    expect(
      resolveFlashcardPool(
        config({ poolFilter: "due", direction: "standard" }),
        c,
      ),
    ).toEqual([]);
    // mixed config picks the production (romaji → kana) variant
    const cfg = config({ poolFilter: "due", direction: "mixed" });
    const pool = resolveFlashcardPool(cfg, c);
    expect(pool).toHaveLength(1);
    const [question] = buildFlashcardQuestions(pool, cfg, c);
    expect(question.objective).toBe("production");
    expect(question.prompt).toBe(kana.romaji);
  });

  it("legacy item-level records still drive due sessions", () => {
    const reviewSchedule = { [`kanji-n5:${kanji.character}`]: dueRecord() };
    const c = ctx({ reviewSchedule, now: NOW });
    const cfg = config({
      deckId: "kanji-n5",
      poolFilter: "due",
      questionKind: "meaning",
    });
    const pool = resolveFlashcardPool(cfg, c);
    expect(pool).toHaveLength(1);
    const [question] = buildFlashcardQuestions(pool, cfg, c);
    expect(question.objective).toBe("meaning");
  });

  it("type-mode mixed kanji alternates explicit meaning/reading objectives", () => {
    const c = ctx();
    const cfg = config({ deckId: "kanji-n5", challengeMode: "type", sessionSize: 10 });
    const pool = resolveFlashcardPool(cfg, c);
    const questions = buildFlashcardQuestions(pool, cfg, c);
    expect(questions).toHaveLength(10);
    questions.forEach((question, index) => {
      const expectedKind = index % 2 === 0 ? "meaning" : "reading";
      expect(question.kind).toBe(expectedKind);
      expect(question.objective).toBe(expectedKind);
      expect(question.typePrompt).toBe(
        expectedKind === "reading" ? "Type the reading (romaji)" : "Type the meaning",
      );
    });
  });

  it("kanji dataset splits into 80 core + 34 supplementary", () => {
    expect(KANJI_N5.filter((e) => !e.extra)).toHaveLength(80);
    expect(KANJI_N5.filter((e) => e.extra)).toHaveLength(34);
    expect(KANJI_N5).toHaveLength(114);
  });
});
