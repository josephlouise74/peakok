import { describe, expect, it } from "vitest";
import {
  buildMpQuestions,
  hashSeed,
  isMpDeckId,
  MP_DECK_IDS,
  MP_SPEEDRUN_COUNT,
  mulberry32,
  normalizeMpQuestions,
  resolveMatchQuestions,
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
