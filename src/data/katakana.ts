import type { KanaEntry, KanaRow } from "../types";

type EntrySpec = readonly [
  kana: string,
  romaji: string,
  row: KanaRow | null,
  type: KanaEntry["type"],
  accepted?: readonly string[],
];

const SPECS: readonly EntrySpec[] = [
  // basic gojuon — 46
  ["ア", "a", "a", "basic"],
  ["イ", "i", "a", "basic"],
  ["ウ", "u", "a", "basic"],
  ["エ", "e", "a", "basic"],
  ["オ", "o", "a", "basic"],
  ["カ", "ka", "ka", "basic"],
  ["キ", "ki", "ka", "basic"],
  ["ク", "ku", "ka", "basic"],
  ["ケ", "ke", "ka", "basic"],
  ["コ", "ko", "ka", "basic"],
  ["サ", "sa", "sa", "basic"],
  ["シ", "shi", "sa", "basic", ["shi", "si"]],
  ["ス", "su", "sa", "basic"],
  ["セ", "se", "sa", "basic"],
  ["ソ", "so", "sa", "basic"],
  ["タ", "ta", "ta", "basic"],
  ["チ", "chi", "ta", "basic", ["chi", "ti"]],
  ["ツ", "tsu", "ta", "basic", ["tsu", "tu"]],
  ["テ", "te", "ta", "basic"],
  ["ト", "to", "ta", "basic"],
  ["ナ", "na", "na", "basic"],
  ["ニ", "ni", "na", "basic"],
  ["ヌ", "nu", "na", "basic"],
  ["ネ", "ne", "na", "basic"],
  ["ノ", "no", "na", "basic"],
  ["ハ", "ha", "ha", "basic"],
  ["ヒ", "hi", "ha", "basic"],
  ["フ", "fu", "ha", "basic", ["fu", "hu"]],
  ["ヘ", "he", "ha", "basic"],
  ["ホ", "ho", "ha", "basic"],
  ["マ", "ma", "ma", "basic"],
  ["ミ", "mi", "ma", "basic"],
  ["ム", "mu", "ma", "basic"],
  ["メ", "me", "ma", "basic"],
  ["モ", "mo", "ma", "basic"],
  ["ヤ", "ya", "ya", "basic"],
  ["ユ", "yu", "ya", "basic"],
  ["ヨ", "yo", "ya", "basic"],
  ["ラ", "ra", "ra", "basic"],
  ["リ", "ri", "ra", "basic"],
  ["ル", "ru", "ra", "basic"],
  ["レ", "re", "ra", "basic"],
  ["ロ", "ro", "ra", "basic"],
  ["ワ", "wa", "wa", "basic"],
  ["ヲ", "o", "wa", "basic", ["o", "wo"]],
  ["ン", "n", "n", "basic", ["n", "nn"]],
  // dakuten — 20
  ["ガ", "ga", "ka", "dakuten"],
  ["ギ", "gi", "ka", "dakuten"],
  ["グ", "gu", "ka", "dakuten"],
  ["ゲ", "ge", "ka", "dakuten"],
  ["ゴ", "go", "ka", "dakuten"],
  ["ザ", "za", "sa", "dakuten"],
  ["ジ", "ji", "sa", "dakuten", ["ji", "zi"]],
  ["ズ", "zu", "sa", "dakuten", ["zu", "du"]],
  ["ゼ", "ze", "sa", "dakuten"],
  ["ゾ", "zo", "sa", "dakuten"],
  ["ダ", "da", "ta", "dakuten"],
  ["ヂ", "ji", "ta", "dakuten", ["ji", "di"]],
  ["ヅ", "zu", "ta", "dakuten", ["zu", "du"]],
  ["デ", "de", "ta", "dakuten"],
  ["ド", "do", "ta", "dakuten"],
  ["バ", "ba", "ha", "dakuten"],
  ["ビ", "bi", "ha", "dakuten"],
  ["ブ", "bu", "ha", "dakuten"],
  ["ベ", "be", "ha", "dakuten"],
  ["ボ", "bo", "ha", "dakuten"],
  // handakuten — 5
  ["パ", "pa", "ha", "handakuten"],
  ["ピ", "pi", "ha", "handakuten"],
  ["プ", "pu", "ha", "handakuten"],
  ["ペ", "pe", "ha", "handakuten"],
  ["ポ", "po", "ha", "handakuten"],
  // study-only — not a syllable, never quizzed
  ["ー", "chōonpu", null, "study-only"],
  // yōon — 36 (12 rows × ya/yu/yo), mirroring the hiragana set. Row =
  // the base gojuon row. ヂャ/ヂュ/ヂョ are valid but unused in modern
  // Japanese; they read ja/ju/jo.
  ["キャ", "kya", "ka", "yoon"],
  ["キュ", "kyu", "ka", "yoon"],
  ["キョ", "kyo", "ka", "yoon"],
  ["シャ", "sha", "sa", "yoon", ["sha", "sya"]],
  ["シュ", "shu", "sa", "yoon", ["shu", "syu"]],
  ["ショ", "sho", "sa", "yoon", ["sho", "syo"]],
  ["チャ", "cha", "ta", "yoon", ["cha", "tya"]],
  ["チュ", "chu", "ta", "yoon", ["chu", "tyu"]],
  ["チョ", "cho", "ta", "yoon", ["cho", "tyo"]],
  ["ニャ", "nya", "na", "yoon"],
  ["ニュ", "nyu", "na", "yoon"],
  ["ニョ", "nyo", "na", "yoon"],
  ["ヒャ", "hya", "ha", "yoon"],
  ["ヒュ", "hyu", "ha", "yoon"],
  ["ヒョ", "hyo", "ha", "yoon"],
  ["ミャ", "mya", "ma", "yoon"],
  ["ミュ", "myu", "ma", "yoon"],
  ["ミョ", "myo", "ma", "yoon"],
  ["リャ", "rya", "ra", "yoon"],
  ["リュ", "ryu", "ra", "yoon"],
  ["リョ", "ryo", "ra", "yoon"],
  ["ギャ", "gya", "ka", "yoon"],
  ["ギュ", "gyu", "ka", "yoon"],
  ["ギョ", "gyo", "ka", "yoon"],
  ["ジャ", "ja", "sa", "yoon", ["ja", "zya"]],
  ["ジュ", "ju", "sa", "yoon", ["ju", "zyu"]],
  ["ジョ", "jo", "sa", "yoon", ["jo", "zyo"]],
  ["ヂャ", "ja", "ta", "yoon", ["ja", "jya", "dya"]],
  ["ヂュ", "ju", "ta", "yoon", ["ju", "jyu", "dyu"]],
  ["ヂョ", "jo", "ta", "yoon", ["jo", "jyo", "dyo"]],
  ["ビャ", "bya", "ha", "yoon"],
  ["ビュ", "byu", "ha", "yoon"],
  ["ビョ", "byo", "ha", "yoon"],
  ["ピャ", "pya", "ha", "yoon"],
  ["ピュ", "pyu", "ha", "yoon"],
  ["ピョ", "pyo", "ha", "yoon"],
];

// ids derive from romaji, which is not unique per glyph (ジ/ヂ → "ji",
// ズ/ヅ → "zu", オ/ヲ → "o"). The first spec keeps `kata-<romaji>` so
// existing save keys stay valid; later duplicates get `-<kana>` appended.
function withUniqueIds(entries: readonly KanaEntry[]): readonly KanaEntry[] {
  const seen = new Set<string>();
  return entries.map((entry) => {
    if (!seen.has(entry.id)) {
      seen.add(entry.id);
      return entry;
    }
    const id = `${entry.id}-${entry.kana}`;
    seen.add(id);
    return { ...entry, id };
  });
}

export const KATAKANA_ENTRIES: readonly KanaEntry[] = Object.freeze(
  withUniqueIds(
    SPECS.map(([kana, romaji, row, type, accepted]) => ({
      id: `kata-${romaji === "chōonpu" ? "choon" : romaji.split(" ")[0]}`,
      script: "katakana" as const,
      kana,
      romaji,
      type,
      row,
      quiz: type !== "study-only",
      accepted: accepted ?? (type === "study-only" ? [] : [romaji]),
    })),
  ),
);
