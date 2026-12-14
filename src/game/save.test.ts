import { afterEach, describe, expect, it } from "vitest";
import { defaultSave, loadSave, writeSave, SAVE_KEY } from "./save";
import type { SaveData } from "../types";

function mockLocalStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: () => null,
    get length() {
      return store.size;
    },
  };
  (globalThis as { window?: unknown }).window = { localStorage };
  return store;
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe("defaultSave", () => {
  it("returns a complete valid save", () => {
    const save = defaultSave();
    expect(save.prefs.theme).toBe("system");
    expect(save.prefs.sound).toBe(true);
    expect(save.learnPrefs).toEqual({ sessionSize: "all", order: "inOrder" });
    expect(save.mastery).toEqual({
      hiragana: 0,
      katakana: 0,
      "kanji-n5": 0,
      "vocab-opposites": 0,
    });
  });
});

describe("loadSave", () => {
  it("returns defaults when window is unavailable", () => {
    expect(loadSave()).toEqual(defaultSave());
  });

  it("returns defaults when storage is empty", () => {
    mockLocalStorage();
    expect(loadSave()).toEqual(defaultSave());
  });

  it("returns defaults on corrupted JSON", () => {
    mockLocalStorage({ [SAVE_KEY]: "{not json" });
    expect(loadSave()).toEqual(defaultSave());
  });

  it("merges valid fields and clamps out-of-range mastery", () => {
    mockLocalStorage({
      [SAVE_KEY]: JSON.stringify({
        prefs: { theme: "dark", sound: false },
        mastery: { hiragana: 250, "kanji-n5": -10, bogus: 5 },
        packSize: 20,
        learnPrefs: { sessionSize: 30, order: "shuffled" },
      }),
    });
    const save = loadSave();
    expect(save.prefs.theme).toBe("dark");
    expect(save.prefs.sound).toBe(false);
    expect(save.mastery.hiragana).toBe(100);
    expect(save.mastery["kanji-n5"]).toBe(0);
    expect(save.packSize).toBe(20);
    expect(save.learnPrefs).toEqual({ sessionSize: 30, order: "shuffled" });
  });

  it("falls back on invalid enum values", () => {
    mockLocalStorage({
      [SAVE_KEY]: JSON.stringify({
        prefs: { theme: "neon" },
        packSize: 15,
        learnPrefs: { sessionSize: 99, order: "sideways" },
      }),
    });
    const save = loadSave();
    expect(save.prefs.theme).toBe("system");
    expect(save.packSize).toBe(defaultSave().packSize);
    expect(save.learnPrefs).toEqual({ sessionSize: "all", order: "inOrder" });
  });

  it("drops malformed bests entries", () => {
    mockLocalStorage({
      [SAVE_KEY]: JSON.stringify({
        bests: {
          good: { score: 10, timeMs: 1000 },
          bad: { score: "x" },
          worse: "nope",
        },
      }),
    });
    const save = loadSave();
    expect(save.bests.good).toEqual({ score: 10, timeMs: 1000 });
    expect(save.bests.bad).toBeUndefined();
    expect(save.bests.worse).toBeUndefined();
  });

  it("filters non-string seenCorrect ids", () => {
    mockLocalStorage({
      [SAVE_KEY]: JSON.stringify({
        seenCorrect: { hiragana: ["hira-a", 42, null, "hira-i"] },
      }),
    });
    const save = loadSave();
    expect(save.seenCorrect.hiragana).toEqual(["hira-a", "hira-i"]);
  });
});

describe("writeSave / round-trip", () => {
  it("persists and reloads a save", () => {
    const store = mockLocalStorage();
    const save: SaveData = {
      ...defaultSave(),
      mastery: { hiragana: 40, katakana: 10, "kanji-n5": 0, "vocab-opposites": 0 },
    };
    writeSave(save);
    expect(store.has(SAVE_KEY)).toBe(true);
    expect(loadSave().mastery.hiragana).toBe(40);
  });

  it("survives storage write failures", () => {
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: () => null,
        setItem: () => {
          throw new Error("quota");
        },
      },
    };
    expect(() => writeSave(defaultSave())).not.toThrow();
  });
});
