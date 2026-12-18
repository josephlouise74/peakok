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
  ["あ", "a", "a", "basic"],
  ["い", "i", "a", "basic"],
  ["う", "u", "a", "basic"],
  ["え", "e", "a", "basic"],
  ["お", "o", "a", "basic"],
  ["か", "ka", "ka", "basic"],
  ["き", "ki", "ka", "basic"],
  ["く", "ku", "ka", "basic"],
  ["け", "ke", "ka", "basic"],
  ["こ", "ko", "ka", "basic"],
  ["さ", "sa", "sa", "basic"],
  ["し", "shi", "sa", "basic", ["shi", "si"]],
  ["す", "su", "sa", "basic"],
  ["せ", "se", "sa", "basic"],
  ["そ", "so", "sa", "basic"],
  ["た", "ta", "ta", "basic"],
  ["ち", "chi", "ta", "basic", ["chi", "ti"]],
  ["つ", "tsu", "ta", "basic", ["tsu", "tu"]],
  ["て", "te", "ta", "basic"],
  ["と", "to", "ta", "basic"],
  ["な", "na", "na", "basic"],
  ["に", "ni", "na", "basic"],
  ["ぬ", "nu", "na", "basic"],
  ["ね", "ne", "na", "basic"],
  ["の", "no", "na", "basic"],
  ["は", "ha", "ha", "basic"],
  ["ひ", "hi", "ha", "basic"],
  ["ふ", "fu", "ha", "basic", ["fu", "hu"]],
  ["へ", "he", "ha", "basic"],
  ["ほ", "ho", "ha", "basic"],
  ["ま", "ma", "ma", "basic"],
  ["み", "mi", "ma", "basic"],
  ["む", "mu", "ma", "basic"],
  ["め", "me", "ma", "basic"],
  ["も", "mo", "ma", "basic"],
  ["や", "ya", "ya", "basic"],
  ["ゆ", "yu", "ya", "basic"],
  ["よ", "yo", "ya", "basic"],
  ["ら", "ra", "ra", "basic"],
  ["り", "ri", "ra", "basic"],
  ["る", "ru", "ra", "basic"],
  ["れ", "re", "ra", "basic"],
  ["ろ", "ro", "ra", "basic"],
  ["わ", "wa", "wa", "basic"],
  ["を", "wo", "wa", "basic", ["wo", "o"]],
  ["ん", "n", "n", "basic", ["n", "nn"]],
  // dakuten — 20
  ["が", "ga", "ka", "dakuten"],
  ["ぎ", "gi", "ka", "dakuten"],
  ["ぐ", "gu", "ka", "dakuten"],
  ["げ", "ge", "ka", "dakuten"],
  ["ご", "go", "ka", "dakuten"],
  ["ざ", "za", "sa", "dakuten"],
  ["じ", "ji", "sa", "dakuten", ["ji", "zi"]],
  ["ず", "zu", "sa", "dakuten", ["zu", "du"]],
  ["ぜ", "ze", "sa", "dakuten"],
  ["ぞ", "zo", "sa", "dakuten"],
  ["だ", "da", "ta", "dakuten"],
  ["ぢ", "ji", "ta", "dakuten", ["ji", "di"]],
  ["づ", "zu", "ta", "dakuten", ["zu", "du"]],
  ["で", "de", "ta", "dakuten"],
  ["ど", "do", "ta", "dakuten"],
  ["ば", "ba", "ha", "dakuten"],
  ["び", "bi", "ha", "dakuten"],
  ["ぶ", "bu", "ha", "dakuten"],
  ["べ", "be", "ha", "dakuten"],
  ["ぼ", "bo", "ha", "dakuten"],
  // handakuten — 5
  ["ぱ", "pa", "ha", "handakuten"],
  ["ぴ", "pi", "ha", "handakuten"],
  ["ぷ", "pu", "ha", "handakuten"],
  ["ぺ", "pe", "ha", "handakuten"],
  ["ぽ", "po", "ha", "handakuten"],
  // yōon — 36 (12 rows × ya/yu/yo). Row = the base gojuon row for
  // distractor grouping and row-level filtering. ぢゃ/ぢゅ/ぢょ are
  // valid but unused in modern Japanese; they read ja/ju/jo.
  ["きゃ", "kya", "ka", "yoon"],
  ["きゅ", "kyu", "ka", "yoon"],
  ["きょ", "kyo", "ka", "yoon"],
  ["しゃ", "sha", "sa", "yoon", ["sha", "sya"]],
  ["しゅ", "shu", "sa", "yoon", ["shu", "syu"]],
  ["しょ", "sho", "sa", "yoon", ["sho", "syo"]],
  ["ちゃ", "cha", "ta", "yoon", ["cha", "tya"]],
  ["ちゅ", "chu", "ta", "yoon", ["chu", "tyu"]],
  ["ちょ", "cho", "ta", "yoon", ["cho", "tyo"]],
  ["にゃ", "nya", "na", "yoon"],
  ["にゅ", "nyu", "na", "yoon"],
  ["にょ", "nyo", "na", "yoon"],
  ["ひゃ", "hya", "ha", "yoon"],
  ["ひゅ", "hyu", "ha", "yoon"],
  ["ひょ", "hyo", "ha", "yoon"],
  ["みゃ", "mya", "ma", "yoon"],
  ["みゅ", "myu", "ma", "yoon"],
  ["みょ", "myo", "ma", "yoon"],
  ["りゃ", "rya", "ra", "yoon"],
  ["りゅ", "ryu", "ra", "yoon"],
  ["りょ", "ryo", "ra", "yoon"],
  ["ぎゃ", "gya", "ka", "yoon"],
  ["ぎゅ", "gyu", "ka", "yoon"],
  ["ぎょ", "gyo", "ka", "yoon"],
  ["じゃ", "ja", "sa", "yoon", ["ja", "zya"]],
  ["じゅ", "ju", "sa", "yoon", ["ju", "zyu"]],
  ["じょ", "jo", "sa", "yoon", ["jo", "zyo"]],
  ["ぢゃ", "ja", "ta", "yoon", ["ja", "jya", "dya"]],
  ["ぢゅ", "ju", "ta", "yoon", ["ju", "jyu", "dyu"]],
  ["ぢょ", "jo", "ta", "yoon", ["jo", "jyo", "dyo"]],
  ["びゃ", "bya", "ha", "yoon"],
  ["びゅ", "byu", "ha", "yoon"],
  ["びょ", "byo", "ha", "yoon"],
  ["ぴゃ", "pya", "ha", "yoon"],
  ["ぴゅ", "pyu", "ha", "yoon"],
  ["ぴょ", "pyo", "ha", "yoon"],
  // extended — rare foreign-loanword sounds built on ゔ (vu). These have
  // no gojuon row; they only appear in the "all" study list and quizzes.
  ["ゔ", "vu", null, "extended"],
  ["ゔぁ", "va", null, "extended"],
  ["ゔぃ", "vi", null, "extended"],
  ["ゔぇ", "ve", null, "extended"],
  ["ゔぉ", "vo", null, "extended"],
];

// ids derive from romaji, which is not unique per glyph (じ/ぢ → "ji",
// ず/づ → "zu"). The first spec keeps `hira-<romaji>` so existing save
// keys stay valid; later duplicates get `-<kana>` appended.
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

export const HIRAGANA_ENTRIES: readonly KanaEntry[] = Object.freeze(
  withUniqueIds(
    SPECS.map(([kana, romaji, row, type, accepted]) => ({
      id: `hira-${romaji.split(" ")[0]}`,
      script: "hiragana" as const,
      kana,
      romaji,
      type,
      row,
      quiz: true,
      accepted: accepted ?? [romaji],
    })),
  ),
);
