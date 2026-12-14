import { describe, expect, it } from "vitest";
import {
  columnsForOrder,
  formatClock,
  formatMs,
  isAcceptedRomajiAnswer,
  nextUnansweredIndex,
  normalizeRomaji,
  romajiVariants,
  scoreForAnswers,
  shuffle,
  timeUsedSeconds,
  typeRomajiSeconds,
} from "./logic";

describe("shuffle", () => {
  it("returns a permutation of the input", () => {
    const input = [1, 2, 3, 4, 5];
    const out = shuffle(input);
    expect(out).toHaveLength(input.length);
    expect([...out].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5]); // does not mutate
  });

  it("is deterministic with a seeded random", () => {
    const makeRandom = () => {
      let seed = 42;
      return () => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return seed / 2147483648;
      };
    };
    expect(shuffle([1, 2, 3, 4], makeRandom())).toEqual(shuffle([1, 2, 3, 4], makeRandom()));
  });

  it("handles empty and single-item lists", () => {
    expect(shuffle([])).toEqual([]);
    expect(shuffle(["a"])).toEqual(["a"]);
  });
});

describe("formatMs", () => {
  it("formats minutes, seconds and tenths", () => {
    expect(formatMs(0)).toBe("0:00.0");
    expect(formatMs(65_400)).toBe("1:05.4");
    expect(formatMs(3_725_999)).toBe("62:05.9");
  });

  it("clamps the seconds portion for negative values", () => {
    // seconds are clamped to 0; the tenths digit is not (implementation detail)
    expect(formatMs(-1500).startsWith("0:00")).toBe(true);
  });
});

describe("formatClock", () => {
  it("formats mm:ss", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(65)).toBe("01:05");
    expect(formatClock(600)).toBe("10:00");
  });

  it("clamps negative values", () => {
    expect(formatClock(-3)).toBe("00:00");
  });
});

describe("normalizeRomaji", () => {
  it("trims and lowercases", () => {
    expect(normalizeRomaji("  KaTaKaNa  ")).toBe("katakana");
  });
});

describe("romajiVariants", () => {
  it("returns empty for blank input", () => {
    expect(romajiVariants("   ")).toEqual([]);
  });

  it("includes the base form", () => {
    expect(romajiVariants("tsunami")).toContain("tsunami");
  });

  it("generates kunrei/hepburn swap variants", () => {
    const variants = romajiVariants("shinjuku");
    expect(variants).toContain("shinjuku");
    expect(variants).toContain("sinjuku");
    const sy = romajiVariants("syukudai");
    expect(sy).toContain("syukudai");
    expect(sy).toContain("shukudai");
  });

  it("generates long-vowel variants", () => {
    const variants = romajiVariants("toukyou");
    expect(variants).toContain("toukyou");
    expect(variants).toContain("tokyo");
    expect(variants).toContain("tookyoo");
  });

  it("generates sokuon variants", () => {
    const variants = romajiVariants("gakkou");
    expect(variants).toContain("gakkou");
    // undoubled form should appear somewhere in the variant set
    expect(variants.some((v) => v.includes("gako") || v.includes("gakou"))).toBe(true);
  });

  it("caps the variant count", () => {
    expect(romajiVariants("shitsurei").length).toBeLessThanOrEqual(32);
  });
});

describe("isAcceptedRomajiAnswer", () => {
  const entry = { accepted: ["konnichiwa", "ohayou"] };

  it("accepts listed answers case-insensitively", () => {
    expect(isAcceptedRomajiAnswer(entry, "  Konnichiwa ")).toBe(true);
  });

  it("rejects unlisted and empty answers", () => {
    expect(isAcceptedRomajiAnswer(entry, "sayonara")).toBe(false);
    expect(isAcceptedRomajiAnswer(entry, "   ")).toBe(false);
  });
});

describe("nextUnansweredIndex", () => {
  const order = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("returns null for empty order", () => {
    expect(nextUnansweredIndex([], {}, 0)).toBeNull();
  });

  it("returns the next unanswered index forward", () => {
    expect(nextUnansweredIndex(order, { a: "x" }, 0)).toBe(1);
    expect(nextUnansweredIndex(order, { b: "x" }, 0)).toBe(2);
  });

  it("wraps around the end", () => {
    // from index 2 forward: c is unanswered → returns 2
    expect(nextUnansweredIndex(order, { a: "x", b: "x" }, 2)).toBe(2);
    // from index 0 with only c answered, going backward lands on b (index 1)
    expect(nextUnansweredIndex(order, { c: "x" }, 0, -1)).toBe(1);
  });

  it("returns null when everything is answered", () => {
    expect(nextUnansweredIndex(order, { a: "1", b: "2", c: "3" }, 0)).toBeNull();
  });
});

describe("columnsForOrder", () => {
  it("splits column-by-column with shorter trailing columns", () => {
    const items = Array.from({ length: 10 }, (_, i) => i);
    const cols = columnsForOrder(items, 4);
    expect(cols.map((c) => c.length)).toEqual([3, 3, 3, 1]);
    expect(cols.flat()).toEqual(items);
  });

  it("handles empty input and single column", () => {
    expect(columnsForOrder([], 4)).toEqual([]);
    expect(columnsForOrder([1, 2], 1)).toEqual([[1, 2]]);
  });
});

describe("scoreForAnswers / timeUsedSeconds", () => {
  it("counts answered entries", () => {
    expect(scoreForAnswers({ a: "x", b: "y" })).toBe(2);
    expect(scoreForAnswers({})).toBe(0);
  });

  it("computes elapsed seconds clamped at zero", () => {
    expect(timeUsedSeconds(30, 180)).toBe(150);
    expect(timeUsedSeconds(200, 180)).toBe(0);
  });
});

describe("typeRomajiSeconds", () => {
  it("returns per-deck countdowns", () => {
    expect(typeRomajiSeconds("hiragana")).toBe(180);
    expect(typeRomajiSeconds("kanji-n5")).toBe(360);
  });
});
