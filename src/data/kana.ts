import type { KanaEntry, KanaRow, KanaScript, KanaSet, ScriptChoice } from "../types";

interface KanaRowSpec {
  set: KanaSet;
  row: KanaRow;
  romajiLabel: string;
  hiraganaLabel: string;
  katakanaLabel: string;
  romaji: string[];
  hiragana: string[];
  katakana: string[];
}

const ROW_SPECS: readonly KanaRowSpec[] = [
  {
    set: "basic", row: "a", romajiLabel: "A-row",
    hiraganaLabel: "あ行", katakanaLabel: "ア行",
    romaji: ["a", "i", "u", "e", "o"],
    hiragana: ["あ", "い", "う", "え", "お"],
    katakana: ["ア", "イ", "ウ", "エ", "オ"],
  },
  {
    set: "basic", row: "ka", romajiLabel: "K-row",
    hiraganaLabel: "か行", katakanaLabel: "カ行",
    romaji: ["ka", "ki", "ku", "ke", "ko"],
    hiragana: ["か", "き", "く", "け", "こ"],
    katakana: ["カ", "キ", "ク", "ケ", "コ"],
  },
  {
    set: "basic", row: "sa", romajiLabel: "S-row",
    hiraganaLabel: "さ行", katakanaLabel: "サ行",
    romaji: ["sa", "shi", "su", "se", "so"],
    hiragana: ["さ", "し", "す", "せ", "そ"],
    katakana: ["サ", "シ", "ス", "セ", "ソ"],
  },
  {
    set: "basic", row: "ta", romajiLabel: "T-row",
    hiraganaLabel: "た行", katakanaLabel: "タ行",
    romaji: ["ta", "chi", "tsu", "te", "to"],
    hiragana: ["た", "ち", "つ", "て", "と"],
    katakana: ["タ", "チ", "ツ", "テ", "ト"],
  },
  {
    set: "basic", row: "na", romajiLabel: "N-row",
    hiraganaLabel: "な行", katakanaLabel: "ナ行",
    romaji: ["na", "ni", "nu", "ne", "no"],
    hiragana: ["な", "に", "ぬ", "ね", "の"],
    katakana: ["ナ", "ニ", "ヌ", "ネ", "ノ"],
  },
  {
    set: "basic", row: "ha", romajiLabel: "H-row",
    hiraganaLabel: "は行", katakanaLabel: "ハ行",
    romaji: ["ha", "hi", "fu", "he", "ho"],
    hiragana: ["は", "ひ", "ふ", "へ", "ほ"],
    katakana: ["ハ", "ヒ", "フ", "ヘ", "ホ"],
  },
  {
    set: "basic", row: "ma", romajiLabel: "M-row",
    hiraganaLabel: "ま行", katakanaLabel: "マ行",
    romaji: ["ma", "mi", "mu", "me", "mo"],
    hiragana: ["ま", "み", "む", "め", "も"],
    katakana: ["マ", "ミ", "ム", "メ", "モ"],
  },
  {
    set: "basic", row: "ya", romajiLabel: "Y-row",
    hiraganaLabel: "や行", katakanaLabel: "ヤ行",
    romaji: ["ya", "yu", "yo"],
    hiragana: ["や", "ゆ", "よ"],
    katakana: ["ヤ", "ユ", "ヨ"],
  },
  {
    set: "basic", row: "ra", romajiLabel: "R-row",
    hiraganaLabel: "ら行", katakanaLabel: "ラ行",
    romaji: ["ra", "ri", "ru", "re", "ro"],
    hiragana: ["ら", "り", "る", "れ", "ろ"],
    katakana: ["ラ", "リ", "ル", "レ", "ロ"],
  },
  {
    set: "basic", row: "wa", romajiLabel: "W-row",
    hiraganaLabel: "わ行", katakanaLabel: "ワ行",
    romaji: ["wa", "wo"],
    hiragana: ["わ", "を"],
    katakana: ["ワ", "ヲ"],
  },
  {
    set: "basic", row: "n", romajiLabel: "N",
    hiraganaLabel: "ん", katakanaLabel: "ン",
    romaji: ["n"],
    hiragana: ["ん"],
    katakana: ["ン"],
  },
  {
    set: "dakuten", row: "ga", romajiLabel: "GA-row",
    hiraganaLabel: "が行", katakanaLabel: "ガ行",
    romaji: ["ga", "gi", "gu", "ge", "go"],
    hiragana: ["が", "ぎ", "ぐ", "げ", "ご"],
    katakana: ["ガ", "ギ", "グ", "ゲ", "ゴ"],
  },
  {
    set: "dakuten", row: "za", romajiLabel: "ZA-row",
    hiraganaLabel: "ざ行", katakanaLabel: "ザ行",
    romaji: ["za", "ji", "zu", "ze", "zo"],
    hiragana: ["ざ", "じ", "ず", "ぜ", "ぞ"],
    katakana: ["ザ", "ジ", "ズ", "ゼ", "ゾ"],
  },
  {
    set: "dakuten", row: "da", romajiLabel: "DA-row",
    hiraganaLabel: "だ行", katakanaLabel: "ダ行",
    romaji: ["da", "ji (di)", "zu (du)", "de", "do"],
    hiragana: ["だ", "ぢ", "づ", "で", "ど"],
    katakana: ["ダ", "ヂ", "ヅ", "デ", "ド"],
  },
  {
    set: "dakuten", row: "ba", romajiLabel: "BA-row",
    hiraganaLabel: "ば行", katakanaLabel: "バ行",
    romaji: ["ba", "bi", "bu", "be", "bo"],
    hiragana: ["ば", "び", "ぶ", "べ", "ぼ"],
    katakana: ["バ", "ビ", "ブ", "ベ", "ボ"],
  },
  {
    set: "dakuten", row: "pa", romajiLabel: "PA-row",
    hiraganaLabel: "ぱ行", katakanaLabel: "パ行",
    romaji: ["pa", "pi", "pu", "pe", "po"],
    hiragana: ["ぱ", "ぴ", "ぷ", "ぺ", "ぽ"],
    katakana: ["パ", "ピ", "プ", "ペ", "ポ"],
  },
  {
    set: "combo", row: "kya", romajiLabel: "KYA",
    hiraganaLabel: "きゃ", katakanaLabel: "キャ",
    romaji: ["kya", "kyu", "kyo"],
    hiragana: ["きゃ", "きゅ", "きょ"],
    katakana: ["キャ", "キュ", "キョ"],
  },
  {
    set: "combo", row: "sha", romajiLabel: "SHA",
    hiraganaLabel: "しゃ", katakanaLabel: "シャ",
    romaji: ["sha", "shu", "sho"],
    hiragana: ["しゃ", "しゅ", "しょ"],
    katakana: ["シャ", "シュ", "ショ"],
  },
  {
    set: "combo", row: "cha", romajiLabel: "CHA",
    hiraganaLabel: "ちゃ", katakanaLabel: "チャ",
    romaji: ["cha", "chu", "cho"],
    hiragana: ["ちゃ", "ちゅ", "ちょ"],
    katakana: ["チャ", "チュ", "チョ"],
  },
  {
    set: "combo", row: "nya", romajiLabel: "NYA",
    hiraganaLabel: "にゃ", katakanaLabel: "ニャ",
    romaji: ["nya", "nyu", "nyo"],
    hiragana: ["にゃ", "にゅ", "にょ"],
    katakana: ["ニャ", "ニュ", "ニョ"],
  },
  {
    set: "combo", row: "hya", romajiLabel: "HYA",
    hiraganaLabel: "ひゃ", katakanaLabel: "ヒャ",
    romaji: ["hya", "hyu", "hyo"],
    hiragana: ["ひゃ", "ひゅ", "ひょ"],
    katakana: ["ヒャ", "ヒュ", "ヒョ"],
  },
  {
    set: "combo", row: "mya", romajiLabel: "MYA",
    hiraganaLabel: "みゃ", katakanaLabel: "ミャ",
    romaji: ["mya", "myu", "myo"],
    hiragana: ["みゃ", "みゅ", "みょ"],
    katakana: ["ミャ", "ミュ", "ミョ"],
  },
  {
    set: "combo", row: "rya", romajiLabel: "RYA",
    hiraganaLabel: "りゃ", katakanaLabel: "リャ",
    romaji: ["rya", "ryu", "ryo"],
    hiragana: ["りゃ", "りゅ", "りょ"],
    katakana: ["リャ", "リュ", "リョ"],
  },
  {
    set: "combo", row: "gya", romajiLabel: "GYA",
    hiraganaLabel: "ぎゃ", katakanaLabel: "ギャ",
    romaji: ["gya", "gyu", "gyo"],
    hiragana: ["ぎゃ", "ぎゅ", "ぎょ"],
    katakana: ["ギャ", "ギュ", "ギョ"],
  },
  {
    set: "combo", row: "ja", romajiLabel: "JA",
    hiraganaLabel: "じゃ", katakanaLabel: "ジャ",
    romaji: ["ja", "ju", "jo"],
    hiragana: ["じゃ", "じゅ", "じょ"],
    katakana: ["ジャ", "ジュ", "ジョ"],
  },
  {
    set: "combo", row: "bya", romajiLabel: "BYA",
    hiraganaLabel: "びゃ", katakanaLabel: "ビャ",
    romaji: ["bya", "byu", "byo"],
    hiragana: ["びゃ", "びゅ", "びょ"],
    katakana: ["ビャ", "ビュ", "ビョ"],
  },
  {
    set: "combo", row: "pya", romajiLabel: "PYA",
    hiraganaLabel: "ぴゃ", katakanaLabel: "ピャ",
    romaji: ["pya", "pyu", "pyo"],
    hiragana: ["ぴゃ", "ぴゅ", "ぴょ"],
    katakana: ["ピャ", "ピュ", "ピョ"],
  },
];

function entriesForScript(script: KanaScript): KanaEntry[] {
  return ROW_SPECS.flatMap((spec) =>
    spec.romaji.map((romaji, index) => ({
      kana: script === "hiragana" ? spec.hiragana[index] : spec.katakana[index],
      romaji,
      script,
      set: spec.set,
      row: spec.row,
    })),
  );
}

export const KANA_ENTRIES: readonly KanaEntry[] = Object.freeze([
  ...entriesForScript("hiragana"),
  ...entriesForScript("katakana"),
]);

export const SCRIPT_LABELS: Record<ScriptChoice, string> = {
  hiragana: "Hiragana",
  katakana: "Katakana",
  both: "Both scripts",
};

export const MODE_LABELS = {
  basic: "Basic",
  dakuten: "Dakuten",
  combos: "Combos",
  all: "All",
} as const;

const SETS_FOR_MODE: Record<keyof typeof MODE_LABELS, readonly KanaSet[]> = {
  basic: ["basic"],
  dakuten: ["dakuten"],
  combos: ["combo"],
  all: ["basic", "dakuten", "combo"],
};

export function entriesForMode(mode: keyof typeof MODE_LABELS, script: ScriptChoice): readonly KanaEntry[] {
  const sets = new Set(SETS_FOR_MODE[mode]);
  return KANA_ENTRIES.filter((entry) => sets.has(entry.set) && (script === "both" || entry.script === script));
}

export function rowLabel(entry: KanaEntry): string {
  const spec = ROW_SPECS.find((candidate) => candidate.row === entry.row && candidate.set === entry.set);
  if (!spec) return entry.row;
  const kanaLabel = entry.script === "hiragana" ? spec.hiraganaLabel : spec.katakanaLabel;
  return `${kanaLabel} · ${spec.romajiLabel}`;
}

export function entryKey(entry: KanaEntry): string {
  return `${entry.script}:${entry.set}:${entry.row}:${entry.romaji}`;
}

export function isValidKana(entry: KanaEntry): boolean {
  const pattern = entry.script === "hiragana" ? /^[\u3040-\u309F]+$/ : /^[\u30A0-\u30FF]+$/;
  return pattern.test(entry.kana);
}

if (process.env.NODE_ENV === "development") {
  for (const entry of KANA_ENTRIES) {
    if (!isValidKana(entry)) {
      console.error("Invalid kana entry", entry);
    }
  }
}
