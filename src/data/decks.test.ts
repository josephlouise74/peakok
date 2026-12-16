import { describe, expect, it } from "vitest";
import { DECKS, getDeckEntries } from "./decks";
import { HIRAGANA_ENTRIES } from "./hiragana";
import { KATAKANA_ENTRIES } from "./katakana";
import { KANJI_N5 } from "./kanjiN5";
import { buildTyperPool } from "./typer";
import type { KanaEntry, KanjiN5Entry } from "../types";

function idsOf(entries: readonly { id: string }[]): string[] {
  return entries.map((entry) => entry.id);
}

describe("kana datasets", () => {
  it("hiragana ids are unique", () => {
    expect(new Set(idsOf(HIRAGANA_ENTRIES)).size).toBe(HIRAGANA_ENTRIES.length);
  });

  it("katakana ids are unique", () => {
    expect(new Set(idsOf(KATAKANA_ENTRIES)).size).toBe(KATAKANA_ENTRIES.length);
  });

  it("keeps the canonical id on the first glyph of a shared romaji", () => {
    const ji = HIRAGANA_ENTRIES.filter((e) => e.romaji === "ji");
    expect(ji.map((e) => e.kana).sort()).toEqual(["じ", "ぢ"]);
    expect(ji.find((e) => e.kana === "じ")?.id).toBe("hira-ji");
    expect(ji.find((e) => e.kana === "ぢ")?.id).not.toBe("hira-ji");

    const o = KATAKANA_ENTRIES.filter((e) => e.romaji === "o");
    expect(o.map((e) => e.kana).sort()).toEqual(["オ", "ヲ"]);
    expect(o.find((e) => e.kana === "オ")?.id).toBe("kata-o");
    expect(o.find((e) => e.kana === "ヲ")?.id).not.toBe("kata-o");
  });

  it("every kana entry has a non-empty accepted list for quiz entries", () => {
    for (const entry of [...HIRAGANA_ENTRIES, ...KATAKANA_ENTRIES]) {
      if (entry.quiz) expect(entry.accepted.length).toBeGreaterThan(0);
    }
  });
});

describe("getDeckEntries script purity", () => {
  it("hiragana deck returns only hiragana entries", () => {
    for (const includeDakuten of [false, true]) {
      const entries = getDeckEntries("hiragana", includeDakuten) as readonly KanaEntry[];
      expect(entries.length).toBeGreaterThan(0);
      for (const entry of entries) expect(entry.script).toBe("hiragana");
    }
  });

  it("katakana deck returns only katakana entries", () => {
    for (const includeDakuten of [false, true]) {
      const entries = getDeckEntries("katakana", includeDakuten) as readonly KanaEntry[];
      expect(entries.length).toBeGreaterThan(0);
      for (const entry of entries) expect(entry.script).toBe("katakana");
    }
  });

  it("kanji deck returns only kanji entries with readings", () => {
    const entries = getDeckEntries("kanji-n5", false) as readonly KanjiN5Entry[];
    expect(entries).toBe(KANJI_N5);
    for (const entry of entries) {
      expect(entry.character).toMatch(/[一-龯]/);
      expect(entry.onyomi.length + entry.kunyomi.length).toBeGreaterThan(0);
    }
  });

  it("dakuten toggle selects 46 basic vs 107 quiz kana entries", () => {
    // 46 basic + 20 dakuten + 5 handakuten + 36 yōon per script
    expect(getDeckEntries("hiragana", false)).toHaveLength(46);
    expect(getDeckEntries("hiragana", true)).toHaveLength(107);
    expect(getDeckEntries("katakana", false)).toHaveLength(46);
    expect(getDeckEntries("katakana", true)).toHaveLength(107);
  });

  it("yōon entries: 36 per script with canonical readings and variants", () => {
    for (const entries of [HIRAGANA_ENTRIES, KATAKANA_ENTRIES]) {
      const yoon = entries.filter((e) => e.type === "yoon");
      expect(yoon).toHaveLength(36);
      for (const entry of yoon) {
        expect(entry.quiz).toBe(true);
        expect(entry.accepted.length).toBeGreaterThan(0);
        expect(entry.accepted).toContain(entry.romaji);
        expect(entry.row).not.toBeNull();
      }
    }
    const kya = HIRAGANA_ENTRIES.find((e) => e.kana === "きゃ");
    expect(kya?.romaji).toBe("kya");
    expect(kya?.accepted).toContain("kya");
    const shu = HIRAGANA_ENTRIES.find((e) => e.kana === "しゅ");
    expect(shu?.accepted).toEqual(expect.arrayContaining(["shu", "syu"]));
    // ぢゃ-row reads ja/ju/jo with jya/dya variants
    const dya = HIRAGANA_ENTRIES.find((e) => e.kana === "ぢゃ");
    expect(dya?.romaji).toBe("ja");
    expect(dya?.accepted).toEqual(expect.arrayContaining(["ja", "jya", "dya"]));
  });
});

describe("buildTyperPool", () => {
  it("keeps scripts separated per deck", () => {
    const hira = buildTyperPool("hiragana", true);
    const kata = buildTyperPool("katakana", true);
    const kanji = buildTyperPool("kanji-n5", false);
    expect(hira.every((e) => /[ぁ-ゖ]/.test(e.glyph))).toBe(true);
    expect(kata.every((e) => /[ァ-ヺ]/.test(e.glyph))).toBe(true);
    expect(kanji.every((e) => /[一-龯]/.test(e.glyph))).toBe(true);
    expect(hira.some((e) => /[ァ-ヺ]/.test(e.glyph))).toBe(false);
    expect(kata.some((e) => /[ぁ-ゖ]/.test(e.glyph))).toBe(false);
  });

  it("produces unique ids and valid accepted answers", () => {
    for (const deck of DECKS) {
      if (!deck.modes.includes("typeRomaji")) continue;
      const pool = buildTyperPool(deck.id, true);
      expect(new Set(pool.map((e) => e.id)).size).toBe(pool.length);
      for (const entry of pool) {
        expect(entry.accepted.length).toBeGreaterThan(0);
        expect(entry.accepted).toContain(entry.canonical);
      }
    }
  });

  it("respects the dakuten toggle for kana decks", () => {
    expect(buildTyperPool("hiragana", false)).toHaveLength(46);
    expect(buildTyperPool("hiragana", true)).toHaveLength(107);
    expect(buildTyperPool("katakana", false)).toHaveLength(46);
    expect(buildTyperPool("katakana", true)).toHaveLength(107);
  });
});
