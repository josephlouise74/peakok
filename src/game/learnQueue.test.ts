import { describe, expect, it } from "vitest";
import { buildLearnQueue } from "./learnQueue";
import { KANJI_N5 } from "../data/kanjiN5";
import type { LearnPrefs } from "../types";

function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const ALL_IDS = KANJI_N5.map((entry) => entry.character);
const SUBSET = ALL_IDS.slice(0, 20);

const prefs = (overrides: Partial<LearnPrefs> = {}): LearnPrefs => ({
  sessionSize: "all",
  order: "inOrder",
  ...overrides,
});

describe("buildLearnQueue", () => {
  it("returns an empty queue for no learn ids", () => {
    expect(buildLearnQueue([], prefs())).toEqual([]);
  });

  it("keeps dataset order for inOrder sessions", () => {
    const queue = buildLearnQueue(SUBSET, prefs(), seededRandom(1));
    expect(queue).toEqual(SUBSET);
  });

  it("ignores ids that are not kanji characters", () => {
    const queue = buildLearnQueue(["not-a-kanji", ...SUBSET.slice(0, 3), "also-bad"], prefs());
    expect(queue).toEqual(SUBSET.slice(0, 3));
  });

  it("sessionSize smaller than the pool picks that many unique cards", () => {
    const queue = buildLearnQueue(
      ALL_IDS,
      prefs({ sessionSize: 15, order: "shuffled" }),
      seededRandom(7),
    );
    expect(queue).toHaveLength(15);
    expect(new Set(queue).size).toBe(15);
    for (const character of queue) {
      expect(ALL_IDS).toContain(character);
    }
  });

  it("inOrder + sessionSize keeps dataset order among the picked cards", () => {
    const queue = buildLearnQueue(
      ALL_IDS,
      prefs({ sessionSize: 30, order: "inOrder" }),
      seededRandom(3),
    );
    expect(queue).toHaveLength(30);
    const positions = queue.map((c) => ALL_IDS.indexOf(c));
    const sorted = [...positions].sort((a, b) => a - b);
    expect(positions).toEqual(sorted);
  });

  it("shuffled order produces a permutation of the pool", () => {
    const queue = buildLearnQueue(SUBSET, prefs({ order: "shuffled" }), seededRandom(11));
    expect(queue).toHaveLength(SUBSET.length);
    expect([...queue].sort()).toEqual([...SUBSET].sort());
  });

  it("sessionSize larger than the pool returns the whole pool", () => {
    const queue = buildLearnQueue(SUBSET, prefs({ sessionSize: 50 }), seededRandom(5));
    expect(queue).toHaveLength(SUBSET.length);
  });

  it("is deterministic for a fixed random source", () => {
    const a = buildLearnQueue(
      ALL_IDS,
      prefs({ sessionSize: 15, order: "shuffled" }),
      seededRandom(99),
    );
    const b = buildLearnQueue(
      ALL_IDS,
      prefs({ sessionSize: 15, order: "shuffled" }),
      seededRandom(99),
    );
    expect(a).toEqual(b);
  });
});
