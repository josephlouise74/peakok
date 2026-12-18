import { describe, expect, it } from "vitest";
import {
  buildMpQuestions,
  buildMpTypeQuestions,
  describeMpContent,
  hashSeed,
  isMpDeckId,
  isMpPlayMode,
  MP_DECK_IDS,
  MP_KANA_TYPES,
  MP_SPEEDRUN_COUNT,
  mpDeckSupportsTypeRomaji,
  mpPoolSize,
  mpTypeRomajiPoolSize,
  mulberry32,
  normalizeMpContent,
  normalizeMpQuestions,
  resolveMatchQuestions,
  resolveMpEffectiveCount,
  resolveMpQuestionCount,
  toMpPublicQuestion,
} from "./mpQuestions";

describe("mpQuestions", () => {
  it("produces an identical question sequence for the same seed", () => {
    const a = buildMpQuestions("hiragana", "seed-abc-123", 20);
    const b = buildMpQuestions("hiragana", "seed-abc-123", 20);
    expect(a.map((q) => q.itemId)).toEqual(b.map((q) => q.itemId));
    expect(a.map((q) => q.options)).toEqual(b.map((q) => q.options));
    expect(a.map((q) => q.answerIndex)).toEqual(b.map((q) => q.answerIndex));
  });

  it("produces a different sequence for a different seed", () => {
    const a = buildMpQuestions("hiragana", "seed-abc-123", 20);
    const b = buildMpQuestions("hiragana", "seed-xyz-999", 20);
    expect(a.map((q) => q.itemId)).not.toEqual(b.map((q) => q.itemId));
  });

  it("clamps question count to the deck maximum", () => {
    expect(buildMpQuestions("kanji-n5", "s", 20)).toHaveLength(MP_SPEEDRUN_COUNT["kanji-n5"]);
    expect(buildMpQuestions("hiragana", "s", 20)).toHaveLength(20);
    expect(buildMpQuestions("hiragana", "s", 10)).toHaveLength(10);
  });

  it("resolveMpQuestionCount clamps to deck max", () => {
    expect(resolveMpQuestionCount("kanji-n5", 20)).toBe(10);
    expect(resolveMpQuestionCount("kanji-n5", 10)).toBe(10);
    expect(resolveMpQuestionCount("hiragana", 10)).toBe(10);
    expect(resolveMpQuestionCount("hiragana")).toBe(20);
  });

  it("isMpDeckId only accepts supported decks", () => {
    for (const id of MP_DECK_IDS) expect(isMpDeckId(id)).toBe(true);
    expect(isMpDeckId("mixed")).toBe(false);
    expect(isMpDeckId(42)).toBe(false);
  });

  it("mulberry32 is deterministic", () => {
    const a = mulberry32(123)();
    const b = mulberry32(123)();
    expect(a).toBe(b);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(1);
  });

  it("hashSeed is stable", () => {
    expect(hashSeed("abc")).toBe(hashSeed("abc"));
    expect(hashSeed("abc")).not.toBe(hashSeed("abd"));
  });
});

describe("server-driven questions", () => {
  const full = buildMpQuestions("hiragana", "seed-1", 10);

  it("toMpPublicQuestion strips every answer-bearing field", () => {
    for (const q of full) {
      const pub = toMpPublicQuestion(q);
      expect(pub).not.toHaveProperty("answerIndex");
      expect(pub).not.toHaveProperty("answerLabel");
      expect(pub).not.toHaveProperty("accepted");
      expect(pub).not.toHaveProperty("revealKana");
      expect(pub).not.toHaveProperty("freeTextAccepted");
      expect(pub.options.length).toBe(q.options.length);
      expect(pub.prompt).toBe(q.prompt);
    }
  });

  it("normalizeMpQuestions round-trips sanitized payloads and rejects junk", () => {
    const raw = full.map(toMpPublicQuestion);
    const parsed = normalizeMpQuestions(JSON.parse(JSON.stringify(raw)));
    expect(parsed).toHaveLength(raw.length);
    expect(parsed?.[0].options).toEqual(raw[0].options);
    expect(normalizeMpQuestions(null)).toBeNull();
    expect(normalizeMpQuestions([])).toBeNull();
    expect(normalizeMpQuestions([{ prompt: 1, options: [] }])).toBeNull();
    expect(normalizeMpQuestions([{ itemId: "x", prompt: "y", options: [1] }])).toBeNull();
  });

  it("resolveMatchQuestions prefers server questions, falls back to seed", () => {
    const server = full.map(toMpPublicQuestion);
    const src = {
      questions: server,
      seed: "seed-1",
      questionCount: 10,
      settings: { deckId: "hiragana" },
    };
    expect(resolveMatchQuestions(src)).toEqual(server);
    // legacy match without server questions rebuilds deterministically
    const legacy = resolveMatchQuestions({ ...src, questions: null });
    expect(legacy.map((q) => q.prompt)).toEqual(full.map((q) => q.prompt));
    expect(legacy[0]).not.toHaveProperty("answerIndex");
  });
});

describe("content config & pool sizing", () => {
  it("isMpPlayMode accepts only known modes", () => {
    expect(isMpPlayMode("speedrun")).toBe(true);
    expect(isMpPlayMode("typeRomaji")).toBe(true);
    expect(isMpPlayMode("mixed")).toBe(false);
    expect(isMpPlayMode(1)).toBe(false);
  });

  it("mpDeckSupportsTypeRomaji excludes vocab-opposites", () => {
    expect(mpDeckSupportsTypeRomaji("hiragana")).toBe(true);
    expect(mpDeckSupportsTypeRomaji("katakana")).toBe(true);
    expect(mpDeckSupportsTypeRomaji("kanji-n5")).toBe(true);
    expect(mpDeckSupportsTypeRomaji("vocab-opposites")).toBe(false);
  });

  it("normalizeMpContent drops unknown values and empty arrays", () => {
    expect(normalizeMpContent(null)).toEqual({});
    expect(normalizeMpContent("junk")).toEqual({});
    expect(normalizeMpContent({ kanaTypes: ["basic", "bogus", "dakuten"] })).toEqual({
      kanaTypes: ["basic", "dakuten"],
    });
    expect(normalizeMpContent({ kanaTypes: [] })).toEqual({});
    expect(normalizeMpContent({ kanaRows: ["ka", "bogus", "sa"] })).toEqual({
      kanaRows: ["ka", "sa"],
    });
    expect(normalizeMpContent({ kanaRows: ["bogus"] })).toEqual({});
    expect(normalizeMpContent({ kanjiIds: ["日", "日", "not-a-kanji"] })).toEqual({
      kanjiIds: ["日"],
    });
    expect(normalizeMpContent({ kanjiIds: [] })).toEqual({});
  });

  it("mpPoolSize respects kana category subsets", () => {
    const all = mpPoolSize("hiragana", null);
    const basic = mpPoolSize("hiragana", { kanaTypes: ["basic"] });
    const handaku = mpPoolSize("hiragana", { kanaTypes: ["handakuten"] });
    expect(all).toBeGreaterThan(basic);
    expect(basic).toBe(46);
    expect(handaku).toBe(5);
    expect(mpPoolSize("hiragana", { kanaTypes: [...MP_KANA_TYPES] })).toBe(all);
  });

  it("mpPoolSize supports the yōon category and row refinement", () => {
    expect(mpPoolSize("hiragana", { kanaTypes: ["yoon"] })).toBe(36);
    expect(mpPoolSize("katakana", { kanaTypes: ["yoon"] })).toBe(36);
    // ka row across all types: 5 basic + 5 dakuten + 6 yōon (きゃ行+ぎゃ行)
    expect(mpPoolSize("hiragana", { kanaRows: ["ka"] })).toBe(16);
    // rows combine with categories: basic-only ka row = 5
    expect(mpPoolSize("hiragana", { kanaTypes: ["basic"], kanaRows: ["ka"] })).toBe(5);
    // yōon rows follow their base row: きゃ and ぎゃ both live on "ka"
    const kaYoon = buildMpQuestions("hiragana", "s", 20, {
      kanaTypes: ["yoon"],
      kanaRows: ["ka"],
    });
    expect(kaYoon).toHaveLength(6);
    expect(
      kaYoon.every((q) => ["きゃ", "きゅ", "きょ", "ぎゃ", "ぎゅ", "ぎょ"].includes(q.prompt)),
    ).toBe(true);
  });

  it("mpPoolSize respects custom kanji sets", () => {
    expect(mpPoolSize("kanji-n5", { kanjiIds: ["日", "月", "火"] })).toBe(3);
    expect(mpPoolSize("kanji-n5", null)).toBeGreaterThan(100);
    expect(mpPoolSize("kanji-n5", { kanjiIds: ["bogus"] })).toBeGreaterThan(100);
  });

  it("resolveMpEffectiveCount never exceeds the pool", () => {
    // handakuten-only hiragana pool = 5 → 20 requested clamps to 5
    expect(resolveMpEffectiveCount("hiragana", { kanaTypes: ["handakuten"] }, 20)).toBe(5);
    expect(resolveMpEffectiveCount("hiragana", null, 20)).toBe(20);
    expect(resolveMpEffectiveCount("kanji-n5", { kanjiIds: ["日"] }, 20)).toBe(1);
  });
});

describe("typeRomaji questions", () => {
  it("builds deterministic typed questions with accepted romaji", () => {
    const a = buildMpTypeQuestions("hiragana", "seed-t", 10);
    const b = buildMpTypeQuestions("hiragana", "seed-t", 10);
    expect(a.map((q) => q.itemId)).toEqual(b.map((q) => q.itemId));
    expect(a).toHaveLength(10);
    for (const q of a) {
      expect(q.typePrompt).toBe("Type the romaji");
      expect(q.options).toHaveLength(0);
      expect(q.freeTextAccepted?.length).toBeGreaterThan(0);
      expect(q.freeTextAccepted).toContain(q.answerLabel);
    }
  });

  it("respects kana category and kanji subsets", () => {
    const handaku = buildMpTypeQuestions("katakana", "s", 20, {
      kanaTypes: ["handakuten"],
    });
    expect(handaku.length).toBeLessThanOrEqual(5);
    const kanji = buildMpTypeQuestions("kanji-n5", "s", 20, { kanjiIds: ["日", "月"] });
    expect(kanji).toHaveLength(2);
    expect(new Set(kanji.map((q) => q.prompt))).toEqual(new Set(["日", "月"]));
  });

  it("kanji typed questions use Mode-A labeling and native item ids", () => {
    const qs = buildMpTypeQuestions("kanji-n5", "s", 5, { kanjiIds: ["日"] });
    expect(qs).toHaveLength(1);
    expect(qs[0].typePrompt).toBe("Type one valid reading");
    expect(qs[0].prompt).toBe("日");
    // native kanji id = the character itself (mastery/mistake grouping)
    expect(qs[0].itemId).toBe("日");
    expect(qs[0].freeTextAccepted!.length).toBeGreaterThan(1);
  });

  it("kana typed questions map pool ids back to native entry ids", () => {
    const qs = buildMpTypeQuestions("hiragana", "s", 200, {
      kanaTypes: ["yoon"],
    });
    expect(qs).toHaveLength(36);
    for (const q of qs) {
      expect(q.itemId).toMatch(/^hira-/);
      expect(q.typePrompt).toBe("Type the romaji");
    }
    const kya = qs.find((q) => q.prompt === "きゃ");
    expect(kya?.itemId).toBe("hira-kya");
    expect(kya?.freeTextAccepted).toContain("kya");
  });

  it("type pool size excludes entries without accepted answers", () => {
    expect(mpTypeRomajiPoolSize("hiragana", null)).toBe(mpPoolSize("hiragana", null));
    expect(mpTypeRomajiPoolSize("vocab-opposites", null)).toBe(0);
    expect(mpTypeRomajiPoolSize("kanji-n5", { kanjiIds: ["日"] })).toBe(1);
  });

  it("sanitized payloads keep typePrompt but never accepted answers", () => {
    const pub = buildMpTypeQuestions("hiragana", "s", 5).map(toMpPublicQuestion);
    expect(pub[0].typePrompt).toBe("Type the romaji");
    expect(pub[0]).not.toHaveProperty("freeTextAccepted");
    expect(pub[0]).not.toHaveProperty("answerLabel");
    const parsed = normalizeMpQuestions(JSON.parse(JSON.stringify(pub)));
    expect(parsed?.[0].typePrompt).toBe("Type the romaji");
  });
});

describe("settings descriptions", () => {
  it("describeMpContent summarizes subsets and ignores full pools", () => {
    expect(describeMpContent("hiragana", { kanaTypes: ["basic"] })).toBe("Basic kana");
    expect(
      describeMpContent("hiragana", {
        kanaTypes: ["basic", "dakuten", "handakuten", "yoon", "extended"],
      }),
    ).toBeNull();
    // four of five categories is a real restriction now that extended exists
    expect(
      describeMpContent("hiragana", { kanaTypes: ["basic", "dakuten", "handakuten", "yoon"] }),
    ).toBe("Basic kana + Dakuten (゛) + Handakuten (゜) + Yōon (きゃ…)");
    // three of five categories is a real restriction now that yōon exists
    expect(describeMpContent("hiragana", { kanaTypes: ["basic", "dakuten", "handakuten"] })).toBe(
      "Basic kana + Dakuten (゛) + Handakuten (゜)",
    );
    expect(describeMpContent("hiragana", { kanaRows: ["ka", "sa"] })).toBe("rows: K row, S row");
    expect(describeMpContent("kanji-n5", { kanjiIds: ["日", "月"] })).toBe("2 kanji");
    expect(describeMpContent("kanji-n5", null)).toBeNull();
    expect(describeMpContent("vocab-opposites", { kanaTypes: ["basic"] })).toBeNull();
  });
});
