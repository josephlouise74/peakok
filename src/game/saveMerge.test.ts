import { afterEach, describe, expect, it } from "vitest";
import { defaultSave, loadSave, writeSave } from "./save";
import { mergeSaveData } from "./saveMerge";
import { setOwnerId } from "./owner";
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
  setOwnerId(null);
  delete (globalThis as { window?: unknown }).window;
});

describe("mergeSaveData", () => {
  it("unions seenCorrect, customSelection, and customSets", () => {
    const a = defaultSave();
    a.seenCorrect.hiragana = ["h1", "h2"];
    a.customSelection = ["一", "二"];
    const b = defaultSave();
    b.seenCorrect.hiragana = ["h2", "h3"];
    b.customSelection = ["二", "三"];

    const merged = mergeSaveData(a, b, "a");
    expect(merged.seenCorrect.hiragana.sort()).toEqual(["h1", "h2", "h3"]);
    expect(merged.customSelection.sort()).toEqual(["一", "三", "二"]);
  });

  it("takes the higher score per best key and max stats", () => {
    const a = defaultSave();
    a.bests["kanji-n5:speedrun"] = { score: 100, timeMs: 5000 };
    a.stats["kanji-n5:speedrun"] = { played: 3, correct: 10, bestCombo: 4 };
    const b = defaultSave();
    b.bests["kanji-n5:speedrun"] = { score: 120, timeMs: 9000 };
    b.stats["kanji-n5:speedrun"] = { played: 5, correct: 8, bestCombo: 6 };

    const merged = mergeSaveData(a, b, "a");
    expect(merged.bests["kanji-n5:speedrun"]).toEqual({ score: 120, timeMs: 9000 });
    expect(merged.stats["kanji-n5:speedrun"]).toEqual({
      played: 5,
      correct: 10,
      bestCombo: 6,
    });
  });

  it("keeps the higher mastery level and merges counters", () => {
    const a = defaultSave();
    a.kanaMastery["hira-a"] = { level: 3, correct: 5, wrong: 1, lastSeen: 100 };
    const b = defaultSave();
    b.kanaMastery["hira-a"] = { level: 1, correct: 2, wrong: 4, lastSeen: 200 };

    const merged = mergeSaveData(a, b, "a");
    expect(merged.kanaMastery["hira-a"]).toEqual({
      level: 3,
      correct: 7,
      wrong: 5,
      lastSeen: 200,
    });
  });

  it("prefers the chosen side for scalar prefs", () => {
    const a = defaultSave();
    a.prefs.theme = "dark";
    const b = defaultSave();
    b.prefs.theme = "light";
    expect(mergeSaveData(a, b, "b").prefs.theme).toBe("light");
    expect(mergeSaveData(a, b, "a").prefs.theme).toBe("dark");
  });
});

describe("account-scoped storage", () => {
  it("uses guest keys when no owner is set", () => {
    const store = mockLocalStorage();
    writeSave(defaultSave());
    expect(store.has("pekok-save-v1")).toBe(true);
  });

  it("uses pekok-user:<uid> keys when an owner is set", () => {
    mockLocalStorage();
    setOwnerId("user-123");
    const save: SaveData = { ...defaultSave(), packSize: 10 };
    writeSave(save);
    expect(loadSave().packSize).toBe(10);
    setOwnerId(null);
    expect(loadSave().packSize).not.toBe(10);
  });
});
