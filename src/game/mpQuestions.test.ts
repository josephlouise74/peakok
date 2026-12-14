import { describe, expect, it } from "vitest";
import {
  buildMpQuestions,
  hashSeed,
  isMpDeckId,
  MP_DECK_IDS,
  MP_SPEEDRUN_COUNT,
  mulberry32,
  resolveMpQuestionCount,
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
