// src/data/hiragana.ts
var SPECS = [
  // basic gojuon — 46
  ["\u3042", "a", "a", "basic"],
  ["\u3044", "i", "a", "basic"],
  ["\u3046", "u", "a", "basic"],
  ["\u3048", "e", "a", "basic"],
  ["\u304A", "o", "a", "basic"],
  ["\u304B", "ka", "ka", "basic"],
  ["\u304D", "ki", "ka", "basic"],
  ["\u304F", "ku", "ka", "basic"],
  ["\u3051", "ke", "ka", "basic"],
  ["\u3053", "ko", "ka", "basic"],
  ["\u3055", "sa", "sa", "basic"],
  ["\u3057", "shi", "sa", "basic", ["shi", "si"]],
  ["\u3059", "su", "sa", "basic"],
  ["\u305B", "se", "sa", "basic"],
  ["\u305D", "so", "sa", "basic"],
  ["\u305F", "ta", "ta", "basic"],
  ["\u3061", "chi", "ta", "basic", ["chi", "ti"]],
  ["\u3064", "tsu", "ta", "basic", ["tsu", "tu"]],
  ["\u3066", "te", "ta", "basic"],
  ["\u3068", "to", "ta", "basic"],
  ["\u306A", "na", "na", "basic"],
  ["\u306B", "ni", "na", "basic"],
  ["\u306C", "nu", "na", "basic"],
  ["\u306D", "ne", "na", "basic"],
  ["\u306E", "no", "na", "basic"],
  ["\u306F", "ha", "ha", "basic"],
  ["\u3072", "hi", "ha", "basic"],
  ["\u3075", "fu", "ha", "basic", ["fu", "hu"]],
  ["\u3078", "he", "ha", "basic"],
  ["\u307B", "ho", "ha", "basic"],
  ["\u307E", "ma", "ma", "basic"],
  ["\u307F", "mi", "ma", "basic"],
  ["\u3080", "mu", "ma", "basic"],
  ["\u3081", "me", "ma", "basic"],
  ["\u3082", "mo", "ma", "basic"],
  ["\u3084", "ya", "ya", "basic"],
  ["\u3086", "yu", "ya", "basic"],
  ["\u3088", "yo", "ya", "basic"],
  ["\u3089", "ra", "ra", "basic"],
  ["\u308A", "ri", "ra", "basic"],
  ["\u308B", "ru", "ra", "basic"],
  ["\u308C", "re", "ra", "basic"],
  ["\u308D", "ro", "ra", "basic"],
  ["\u308F", "wa", "wa", "basic"],
  ["\u3092", "wo", "wa", "basic", ["wo", "o"]],
  ["\u3093", "n", "n", "basic", ["n", "nn"]],
  // dakuten — 20
  ["\u304C", "ga", "ka", "dakuten"],
  ["\u304E", "gi", "ka", "dakuten"],
  ["\u3050", "gu", "ka", "dakuten"],
  ["\u3052", "ge", "ka", "dakuten"],
  ["\u3054", "go", "ka", "dakuten"],
  ["\u3056", "za", "sa", "dakuten"],
  ["\u3058", "ji", "sa", "dakuten", ["ji", "zi"]],
  ["\u305A", "zu", "sa", "dakuten", ["zu", "du"]],
  ["\u305C", "ze", "sa", "dakuten"],
  ["\u305E", "zo", "sa", "dakuten"],
  ["\u3060", "da", "ta", "dakuten"],
  ["\u3062", "ji", "ta", "dakuten", ["ji", "di"]],
  ["\u3065", "zu", "ta", "dakuten", ["zu", "du"]],
  ["\u3067", "de", "ta", "dakuten"],
  ["\u3069", "do", "ta", "dakuten"],
  ["\u3070", "ba", "ha", "dakuten"],
  ["\u3073", "bi", "ha", "dakuten"],
  ["\u3076", "bu", "ha", "dakuten"],
  ["\u3079", "be", "ha", "dakuten"],
  ["\u307C", "bo", "ha", "dakuten"],
  // handakuten — 5
  ["\u3071", "pa", "ha", "handakuten"],
  ["\u3074", "pi", "ha", "handakuten"],
  ["\u3077", "pu", "ha", "handakuten"],
  ["\u307A", "pe", "ha", "handakuten"],
  ["\u307D", "po", "ha", "handakuten"],
  // yōon — 36 (12 rows × ya/yu/yo). Row = the base gojuon row for
  // distractor grouping and row-level filtering. ぢゃ/ぢゅ/ぢょ are
  // valid but unused in modern Japanese; they read ja/ju/jo.
  ["\u304D\u3083", "kya", "ka", "yoon"],
  ["\u304D\u3085", "kyu", "ka", "yoon"],
  ["\u304D\u3087", "kyo", "ka", "yoon"],
  ["\u3057\u3083", "sha", "sa", "yoon", ["sha", "sya"]],
  ["\u3057\u3085", "shu", "sa", "yoon", ["shu", "syu"]],
  ["\u3057\u3087", "sho", "sa", "yoon", ["sho", "syo"]],
  ["\u3061\u3083", "cha", "ta", "yoon", ["cha", "tya"]],
  ["\u3061\u3085", "chu", "ta", "yoon", ["chu", "tyu"]],
  ["\u3061\u3087", "cho", "ta", "yoon", ["cho", "tyo"]],
  ["\u306B\u3083", "nya", "na", "yoon"],
  ["\u306B\u3085", "nyu", "na", "yoon"],
  ["\u306B\u3087", "nyo", "na", "yoon"],
  ["\u3072\u3083", "hya", "ha", "yoon"],
  ["\u3072\u3085", "hyu", "ha", "yoon"],
  ["\u3072\u3087", "hyo", "ha", "yoon"],
  ["\u307F\u3083", "mya", "ma", "yoon"],
  ["\u307F\u3085", "myu", "ma", "yoon"],
  ["\u307F\u3087", "myo", "ma", "yoon"],
  ["\u308A\u3083", "rya", "ra", "yoon"],
  ["\u308A\u3085", "ryu", "ra", "yoon"],
  ["\u308A\u3087", "ryo", "ra", "yoon"],
  ["\u304E\u3083", "gya", "ka", "yoon"],
  ["\u304E\u3085", "gyu", "ka", "yoon"],
  ["\u304E\u3087", "gyo", "ka", "yoon"],
  ["\u3058\u3083", "ja", "sa", "yoon", ["ja", "zya"]],
  ["\u3058\u3085", "ju", "sa", "yoon", ["ju", "zyu"]],
  ["\u3058\u3087", "jo", "sa", "yoon", ["jo", "zyo"]],
  ["\u3062\u3083", "ja", "ta", "yoon", ["ja", "jya", "dya"]],
  ["\u3062\u3085", "ju", "ta", "yoon", ["ju", "jyu", "dyu"]],
  ["\u3062\u3087", "jo", "ta", "yoon", ["jo", "jyo", "dyo"]],
  ["\u3073\u3083", "bya", "ha", "yoon"],
  ["\u3073\u3085", "byu", "ha", "yoon"],
  ["\u3073\u3087", "byo", "ha", "yoon"],
  ["\u3074\u3083", "pya", "ha", "yoon"],
  ["\u3074\u3085", "pyu", "ha", "yoon"],
  ["\u3074\u3087", "pyo", "ha", "yoon"],
  // extended — rare foreign-loanword sounds built on ゔ (vu). These have
  // no gojuon row; they only appear in the "all" study list and quizzes.
  ["\u3094", "vu", null, "extended"],
  ["\u3094\u3041", "va", null, "extended"],
  ["\u3094\u3043", "vi", null, "extended"],
  ["\u3094\u3047", "ve", null, "extended"],
  ["\u3094\u3049", "vo", null, "extended"]
];
function withUniqueIds(entries) {
  const seen = /* @__PURE__ */ new Set();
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
var HIRAGANA_ENTRIES = Object.freeze(
  withUniqueIds(
    SPECS.map(([kana, romaji, row, type, accepted]) => ({
      id: `hira-${romaji.split(" ")[0]}`,
      script: "hiragana",
      kana,
      romaji,
      type,
      row,
      quiz: true,
      accepted: accepted ?? [romaji]
    }))
  )
);

// src/data/katakana.ts
var SPECS2 = [
  // basic gojuon — 46
  ["\u30A2", "a", "a", "basic"],
  ["\u30A4", "i", "a", "basic"],
  ["\u30A6", "u", "a", "basic"],
  ["\u30A8", "e", "a", "basic"],
  ["\u30AA", "o", "a", "basic"],
  ["\u30AB", "ka", "ka", "basic"],
  ["\u30AD", "ki", "ka", "basic"],
  ["\u30AF", "ku", "ka", "basic"],
  ["\u30B1", "ke", "ka", "basic"],
  ["\u30B3", "ko", "ka", "basic"],
  ["\u30B5", "sa", "sa", "basic"],
  ["\u30B7", "shi", "sa", "basic", ["shi", "si"]],
  ["\u30B9", "su", "sa", "basic"],
  ["\u30BB", "se", "sa", "basic"],
  ["\u30BD", "so", "sa", "basic"],
  ["\u30BF", "ta", "ta", "basic"],
  ["\u30C1", "chi", "ta", "basic", ["chi", "ti"]],
  ["\u30C4", "tsu", "ta", "basic", ["tsu", "tu"]],
  ["\u30C6", "te", "ta", "basic"],
  ["\u30C8", "to", "ta", "basic"],
  ["\u30CA", "na", "na", "basic"],
  ["\u30CB", "ni", "na", "basic"],
  ["\u30CC", "nu", "na", "basic"],
  ["\u30CD", "ne", "na", "basic"],
  ["\u30CE", "no", "na", "basic"],
  ["\u30CF", "ha", "ha", "basic"],
  ["\u30D2", "hi", "ha", "basic"],
  ["\u30D5", "fu", "ha", "basic", ["fu", "hu"]],
  ["\u30D8", "he", "ha", "basic"],
  ["\u30DB", "ho", "ha", "basic"],
  ["\u30DE", "ma", "ma", "basic"],
  ["\u30DF", "mi", "ma", "basic"],
  ["\u30E0", "mu", "ma", "basic"],
  ["\u30E1", "me", "ma", "basic"],
  ["\u30E2", "mo", "ma", "basic"],
  ["\u30E4", "ya", "ya", "basic"],
  ["\u30E6", "yu", "ya", "basic"],
  ["\u30E8", "yo", "ya", "basic"],
  ["\u30E9", "ra", "ra", "basic"],
  ["\u30EA", "ri", "ra", "basic"],
  ["\u30EB", "ru", "ra", "basic"],
  ["\u30EC", "re", "ra", "basic"],
  ["\u30ED", "ro", "ra", "basic"],
  ["\u30EF", "wa", "wa", "basic"],
  ["\u30F2", "o", "wa", "basic", ["o", "wo"]],
  ["\u30F3", "n", "n", "basic", ["n", "nn"]],
  // dakuten — 20
  ["\u30AC", "ga", "ka", "dakuten"],
  ["\u30AE", "gi", "ka", "dakuten"],
  ["\u30B0", "gu", "ka", "dakuten"],
  ["\u30B2", "ge", "ka", "dakuten"],
  ["\u30B4", "go", "ka", "dakuten"],
  ["\u30B6", "za", "sa", "dakuten"],
  ["\u30B8", "ji", "sa", "dakuten", ["ji", "zi"]],
  ["\u30BA", "zu", "sa", "dakuten", ["zu", "du"]],
  ["\u30BC", "ze", "sa", "dakuten"],
  ["\u30BE", "zo", "sa", "dakuten"],
  ["\u30C0", "da", "ta", "dakuten"],
  ["\u30C2", "ji", "ta", "dakuten", ["ji", "di"]],
  ["\u30C5", "zu", "ta", "dakuten", ["zu", "du"]],
  ["\u30C7", "de", "ta", "dakuten"],
  ["\u30C9", "do", "ta", "dakuten"],
  ["\u30D0", "ba", "ha", "dakuten"],
  ["\u30D3", "bi", "ha", "dakuten"],
  ["\u30D6", "bu", "ha", "dakuten"],
  ["\u30D9", "be", "ha", "dakuten"],
  ["\u30DC", "bo", "ha", "dakuten"],
  // handakuten — 5
  ["\u30D1", "pa", "ha", "handakuten"],
  ["\u30D4", "pi", "ha", "handakuten"],
  ["\u30D7", "pu", "ha", "handakuten"],
  ["\u30DA", "pe", "ha", "handakuten"],
  ["\u30DD", "po", "ha", "handakuten"],
  // study-only — not a syllable, never quizzed
  ["\u30FC", "ch\u014Donpu", null, "study-only"],
  // yōon — 36 (12 rows × ya/yu/yo), mirroring the hiragana set. Row =
  // the base gojuon row. ヂャ/ヂュ/ヂョ are valid but unused in modern
  // Japanese; they read ja/ju/jo.
  ["\u30AD\u30E3", "kya", "ka", "yoon"],
  ["\u30AD\u30E5", "kyu", "ka", "yoon"],
  ["\u30AD\u30E7", "kyo", "ka", "yoon"],
  ["\u30B7\u30E3", "sha", "sa", "yoon", ["sha", "sya"]],
  ["\u30B7\u30E5", "shu", "sa", "yoon", ["shu", "syu"]],
  ["\u30B7\u30E7", "sho", "sa", "yoon", ["sho", "syo"]],
  ["\u30C1\u30E3", "cha", "ta", "yoon", ["cha", "tya"]],
  ["\u30C1\u30E5", "chu", "ta", "yoon", ["chu", "tyu"]],
  ["\u30C1\u30E7", "cho", "ta", "yoon", ["cho", "tyo"]],
  ["\u30CB\u30E3", "nya", "na", "yoon"],
  ["\u30CB\u30E5", "nyu", "na", "yoon"],
  ["\u30CB\u30E7", "nyo", "na", "yoon"],
  ["\u30D2\u30E3", "hya", "ha", "yoon"],
  ["\u30D2\u30E5", "hyu", "ha", "yoon"],
  ["\u30D2\u30E7", "hyo", "ha", "yoon"],
  ["\u30DF\u30E3", "mya", "ma", "yoon"],
  ["\u30DF\u30E5", "myu", "ma", "yoon"],
  ["\u30DF\u30E7", "myo", "ma", "yoon"],
  ["\u30EA\u30E3", "rya", "ra", "yoon"],
  ["\u30EA\u30E5", "ryu", "ra", "yoon"],
  ["\u30EA\u30E7", "ryo", "ra", "yoon"],
  ["\u30AE\u30E3", "gya", "ka", "yoon"],
  ["\u30AE\u30E5", "gyu", "ka", "yoon"],
  ["\u30AE\u30E7", "gyo", "ka", "yoon"],
  ["\u30B8\u30E3", "ja", "sa", "yoon", ["ja", "zya"]],
  ["\u30B8\u30E5", "ju", "sa", "yoon", ["ju", "zyu"]],
  ["\u30B8\u30E7", "jo", "sa", "yoon", ["jo", "zyo"]],
  ["\u30C2\u30E3", "ja", "ta", "yoon", ["ja", "jya", "dya"]],
  ["\u30C2\u30E5", "ju", "ta", "yoon", ["ju", "jyu", "dyu"]],
  ["\u30C2\u30E7", "jo", "ta", "yoon", ["jo", "jyo", "dyo"]],
  ["\u30D3\u30E3", "bya", "ha", "yoon"],
  ["\u30D3\u30E5", "byu", "ha", "yoon"],
  ["\u30D3\u30E7", "byo", "ha", "yoon"],
  ["\u30D4\u30E3", "pya", "ha", "yoon"],
  ["\u30D4\u30E5", "pyu", "ha", "yoon"],
  ["\u30D4\u30E7", "pyo", "ha", "yoon"],
  // extended — foreign-loanword sounds (外来音) from the standard extended
  // katakana tables: small-vowel digraphs and f/v/w combinations. No gojuon
  // row; they appear in the "all" study list and quizzes only.
  ["\u30C6\u30A3", "ti", null, "extended"],
  ["\u30C7\u30A3", "di", null, "extended"],
  ["\u30C8\u30A5", "tu", null, "extended"],
  ["\u30C9\u30A5", "du", null, "extended"],
  ["\u30C6\u30E5", "tyu", null, "extended"],
  ["\u30C7\u30E5", "dyu", null, "extended"],
  ["\u30C1\u30A7", "che", null, "extended"],
  ["\u30B7\u30A7", "she", null, "extended"],
  ["\u30B8\u30A7", "je", null, "extended"],
  ["\u30C4\u30A1", "tsa", null, "extended"],
  ["\u30C4\u30A3", "tsi", null, "extended"],
  ["\u30C4\u30A7", "tse", null, "extended"],
  ["\u30C4\u30A9", "tso", null, "extended"],
  ["\u30D5\u30A1", "fa", null, "extended"],
  ["\u30D5\u30A3", "fi", null, "extended"],
  ["\u30D5\u30A7", "fe", null, "extended"],
  ["\u30D5\u30A9", "fo", null, "extended"],
  ["\u30D5\u30E3", "fya", null, "extended"],
  ["\u30D5\u30E5", "fyu", null, "extended"],
  ["\u30D5\u30E7", "fyo", null, "extended"],
  ["\u30A6\u30A3", "wi", null, "extended"],
  ["\u30A6\u30A7", "we", null, "extended"],
  ["\u30A6\u30A9", "wo", null, "extended"],
  ["\u30F4\u30A1", "va", null, "extended"],
  ["\u30F4\u30A3", "vi", null, "extended"],
  ["\u30F4", "vu", null, "extended"],
  ["\u30F4\u30A7", "ve", null, "extended"],
  ["\u30F4\u30A9", "vo", null, "extended"],
  ["\u30F4\u30E3", "vya", null, "extended"],
  ["\u30F4\u30E5", "vyu", null, "extended"],
  ["\u30F4\u30E7", "vyo", null, "extended"],
  ["\u30A4\u30A7", "ye", null, "extended"],
  ["\u30AF\u30A1", "kwa", null, "extended"],
  ["\u30AF\u30A3", "kwi", null, "extended"],
  ["\u30AF\u30A7", "kwe", null, "extended"],
  ["\u30AF\u30A9", "kwo", null, "extended"],
  ["\u30B0\u30A1", "gwa", null, "extended"],
  ["\u30B0\u30A3", "gwi", null, "extended"],
  ["\u30B0\u30A7", "gwe", null, "extended"],
  ["\u30B0\u30A9", "gwo", null, "extended"],
  ["\u30B9\u30A3", "si", null, "extended"],
  ["\u30BA\u30A3", "zi", null, "extended"]
];
function withUniqueIds2(entries) {
  const seen = /* @__PURE__ */ new Set();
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
var KATAKANA_ENTRIES = Object.freeze(
  withUniqueIds2(
    SPECS2.map(([kana, romaji, row, type, accepted]) => ({
      id: `kata-${romaji === "ch\u014Donpu" ? "choon" : romaji.split(" ")[0]}`,
      script: "katakana",
      kana,
      romaji,
      type,
      row,
      quiz: type !== "study-only",
      accepted: accepted ?? (type === "study-only" ? [] : [romaji])
    }))
  )
);

// src/data/kanjiN5.ts
var r = (kana, romaji) => ({ kana, romaji });
var SPECS3 = [
  // ---- numbers ----
  ["\u4E00", "numbers", [["\u3044\u3061", "ichi"]], [["\u3072\u3068\u3064", "hitotsu"]], "one", "\u4E00\u3064", "\u3072\u3068\u3064", "one thing"],
  ["\u4E8C", "numbers", [["\u306B", "ni"], ["\u3058", "ji"]], [["\u3075\u305F\u3064", "futatsu"], ["\u3075\u305F\u308A", "futari"]], "two", "\u4E8C\u4EBA", "\u3075\u305F\u308A", "two people"],
  ["\u4E09", "numbers", [["\u3055\u3093", "san"]], [["\u307F\u3063\u3064", "mittsu"]], "three", "\u4E09\u6708", "\u3055\u3093\u304C\u3064", "March"],
  ["\u56DB", "numbers", [["\u3057", "shi"]], [["\u3088\u3063\u3064", "yottsu"], ["\u3088\u3093", "yon"]], "four", "\u56DB\u6708", "\u3057\u304C\u3064", "April"],
  ["\u4E94", "numbers", [["\u3054", "go"]], [["\u3044\u3064\u304B", "itsuka"], ["\u3044\u3064\u3064", "itsutsu"]], "five", "\u4E94\u65E5", "\u3044\u3064\u304B", "the 5th day"],
  ["\u516D", "numbers", [["\u308D\u304F", "roku"]], [["\u3080\u3063\u3064", "muttsu"], ["\u3080\u3044", "mui"]], "six", "\u516D\u6708", "\u308D\u304F\u304C\u3064", "June"],
  ["\u4E03", "numbers", [["\u3057\u3061", "shichi"]], [["\u306A\u306A\u3064", "nanatsu"], ["\u306A\u306E", "nano"]], "seven", "\u4E03\u6708", "\u3057\u3061\u304C\u3064", "July"],
  ["\u516B", "numbers", [["\u306F\u3061", "hachi"]], [["\u3084\u3063\u3064", "yattsu"], ["\u3088\u3046", "you"]], "eight", "\u516B\u3064", "\u3084\u3063\u3064", "eight things"],
  ["\u4E5D", "numbers", [["\u304D\u3085\u3046", "kyuu"], ["\u304F", "ku"]], [["\u3053\u3053\u306E\u3064", "kokonotsu"]], "nine", "\u4E5D\u6708", "\u304F\u304C\u3064", "September"],
  ["\u5341", "numbers", [["\u3058\u3085\u3046", "juu"]], [["\u3068\u304A", "too"], ["\u3068", "to"]], "ten", "\u5341\u65E5", "\u3068\u304A\u304B", "the 10th day"],
  ["\u767E", "numbers", [["\u3072\u3083\u304F", "hyaku"], ["\u3073\u3083\u304F", "byaku"]], [["\u3082\u3082", "momo"]], "hundred", "\u767E", "\u3072\u3083\u304F", "hundred"],
  ["\u5343", "numbers", [["\u305B\u3093", "sen"]], [["\u3061", "chi"]], "thousand", "\u5343", "\u305B\u3093", "thousand"],
  ["\u4E07", "numbers", [["\u307E\u3093", "man"], ["\u3070\u3093", "ban"]], [], "ten thousand", "\u4E07", "\u307E\u3093", "ten thousand"],
  ["\u5186", "numbers", [["\u3048\u3093", "en"]], [["\u307E\u308B\u3044", "marui"]], "yen; circle", "\u5186", "\u3048\u3093", "yen"],
  // ---- time ----
  ["\u6642", "time", [["\u3058", "ji"]], [["\u3068\u304D", "toki"], ["\u3069\u304D", "doki"]], "time; hour", "\u6642\u9593", "\u3058\u304B\u3093", "time"],
  ["\u5206", "time", [["\u3076\u3093", "bun"], ["\u3075\u3093", "fun"], ["\u3076", "bu"]], [["\u308F\u3051\u308B", "wakeru"]], "minute; to divide", "\u4E94\u5206", "\u3054\u3075\u3093", "five minutes"],
  ["\u534A", "time", [["\u306F\u3093", "han"]], [["\u306A\u304B\u3070", "nakaba"]], "half", "\u534A\u5206", "\u306F\u3093\u3076\u3093", "half"],
  ["\u5E74", "time", [["\u306D\u3093", "nen"]], [["\u3068\u3057", "toshi"], ["\u3053\u3068\u3057", "kotoshi"]], "year", "\u4ECA\u5E74", "\u3053\u3068\u3057", "this year"],
  ["\u6708", "time", [["\u3052\u3064", "getsu"], ["\u304C\u3064", "gatsu"]], [["\u3064\u304D", "tsuki"]], "month; moon", "\u4E00\u6708", "\u3044\u3061\u304C\u3064", "January"],
  ["\u65E5", "time", [["\u306B\u3061", "nichi"], ["\u3058\u3064", "jitsu"]], [["\u3072", "hi"], ["\u3073", "bi"], ["\u304B", "ka"]], "day; sun", "\u65E5", "\u3072", "day; sun"],
  ["\u706B", "time", [["\u304B", "ka"]], [["\u3072", "hi"], ["\u3073", "bi"], ["\u307B", "ho"]], "fire", "\u706B\u66DC\u65E5", "\u304B\u3088\u3046\u3073", "Tuesday"],
  ["\u6C34", "time", [["\u3059\u3044", "sui"]], [["\u307F\u305A", "mizu"]], "water", "\u6C34\u66DC\u65E5", "\u3059\u3044\u3088\u3046\u3073", "Wednesday"],
  ["\u6728", "time", [["\u307C\u304F", "boku"], ["\u3082\u304F", "moku"]], [["\u304D", "ki"], ["\u3053", "ko"]], "tree", "\u6728\u66DC\u65E5", "\u3082\u304F\u3088\u3046\u3073", "Thursday"],
  ["\u91D1", "time", [["\u304D\u3093", "kin"], ["\u3053\u3093", "kon"], ["\u3054\u3093", "gon"]], [["\u304B\u306D", "kane"], ["\u304B\u306A", "kana"], ["\u304C\u306D", "gane"]], "gold; money", "\u91D1\u66DC\u65E5", "\u304D\u3093\u3088\u3046\u3073", "Friday"],
  ["\u571F", "time", [["\u3069", "do"], ["\u3068", "to"]], [["\u3064\u3061", "tsuchi"]], "earth; soil", "\u571F\u66DC\u65E5", "\u3069\u3088\u3046\u3073", "Saturday"],
  ["\u5F8C", "time", [["\u3054", "go"], ["\u3053\u3046", "kou"]], [["\u306E\u3061", "nochi"], ["\u3046\u3057\u308D", "ushiro"], ["\u3042\u3068", "ato"]], "behind; after", "\u5F8C", "\u3042\u3068", "behind; after"],
  ["\u9593", "time", [["\u304B\u3093", "kan"], ["\u3051\u3093", "ken"]], [["\u3042\u3044\u3060", "aida"], ["\u307E", "ma"], ["\u3042\u3044", "ai"]], "interval; space", "\u6642\u9593", "\u3058\u304B\u3093", "time"],
  ["\u4ECA", "time", [["\u3053\u3093", "kon"], ["\u304D\u3093", "kin"]], [["\u3044\u307E", "ima"]], "now", "\u4ECA", "\u3044\u307E", "now"],
  ["\u6BCE", "time", [["\u307E\u3044", "mai"]], [["\u3054\u3068\u306B", "gotoni"]], "every", "\u6BCE\u65E5", "\u307E\u3044\u306B\u3061", "every day"],
  ["\u5348", "time", [["\u3054", "go"]], [["\u3046\u307E", "uma"]], "noon", "\u5348\u524D", "\u3054\u305C\u3093", "a.m."],
  ["\u9031", "time", [["\u3057\u3085\u3046", "shuu"]], [], "week", "\u6BCE\u9031", "\u307E\u3044\u3057\u3085\u3046", "every week", true],
  ["\u66DC", "time", [["\u3088\u3046", "you"]], [], "weekday suffix", "\u66DC\u65E5", "\u3088\u3046\u3073", "day of the week", true],
  ["\u65E9", "time", [["\u305D\u3046", "sou"]], [["\u306F\u3084\u3044", "hayai"]], "early", "\u65E9\u3044", "\u306F\u3084\u3044", "early", true],
  ["\u6669", "time", [["\u3070\u3093", "ban"]], [], "evening", "\u6669\u3054\u306F\u3093", "\u3070\u3093\u3054\u306F\u3093", "dinner", true],
  // ---- people ----
  ["\u4EBA", "people", [["\u3058\u3093", "jin"], ["\u306B\u3093", "nin"]], [["\u3072\u3068", "hito"]], "person", "\u4EBA", "\u3072\u3068", "person"],
  ["\u7537", "people", [["\u3060\u3093", "dan"], ["\u306A\u3093", "nan"]], [["\u304A\u3068\u3053", "otoko"]], "man", "\u7537\u306E\u4EBA", "\u304A\u3068\u3053\u306E\u3072\u3068", "man"],
  ["\u5973", "people", [["\u3058\u3087", "jo"]], [["\u304A\u3093\u306A", "onna"], ["\u3081", "me"]], "woman", "\u5973\u306E\u4EBA", "\u304A\u3093\u306A\u306E\u3072\u3068", "woman"],
  ["\u5B50", "people", [["\u3057", "shi"], ["\u3059", "su"], ["\u3064", "tsu"]], [["\u3053", "ko"], ["\u306D", "ne"]], "child", "\u5B50\u3069\u3082", "\u3053\u3069\u3082", "child"],
  ["\u7236", "people", [["\u3075", "fu"]], [["\u3061\u3061", "chichi"], ["\u3068\u3046", "tou"]], "father", "\u7236", "\u3061\u3061", "my father"],
  ["\u6BCD", "people", [["\u307C", "bo"]], [["\u306F\u306F", "haha"], ["\u304B\u3042", "kaa"]], "mother", "\u6BCD", "\u306F\u306F", "my mother"],
  ["\u53CB", "people", [["\u3086\u3046", "yuu"]], [["\u3068\u3082", "tomo"]], "friend", "\u53CB\u3060\u3061", "\u3068\u3082\u3060\u3061", "friend"],
  ["\u5148", "people", [["\u305B\u3093", "sen"]], [["\u3055\u304D", "saki"], ["\u307E\u305A", "mazu"]], "ahead; previous", "\u5148\u751F", "\u305B\u3093\u305B\u3044", "teacher"],
  ["\u751F", "people", [["\u305B\u3044", "sei"], ["\u3057\u3087\u3046", "shou"]], [["\u3044\u304D\u308B", "ikiru"], ["\u3046\u307E\u308C\u308B", "umareru"], ["\u304A\u3046", "ou"], ["\u306F\u3048\u308B", "haeru"], ["\u306A\u307E", "nama"]], "life; birth", "\u751F\u5F92", "\u305B\u3044\u3068", "student"],
  // ---- body ----
  ["\u624B", "body", [["\u3057\u3085", "shu"]], [["\u3066", "te"]], "hand", "\u624B", "\u3066", "hand", true],
  ["\u8DB3", "body", [["\u305D\u304F", "soku"]], [["\u3042\u3057", "ashi"], ["\u305F\u308A\u308B", "tariru"]], "foot; leg", "\u8DB3", "\u3042\u3057", "foot", true],
  ["\u76EE", "body", [["\u3082\u304F", "moku"]], [["\u3081", "me"]], "eye", "\u76EE", "\u3081", "eye", true],
  ["\u8033", "body", [["\u3058", "ji"]], [["\u307F\u307F", "mimi"]], "ear", "\u8033", "\u307F\u307F", "ear", true],
  ["\u53E3", "body", [["\u3053\u3046", "kou"], ["\u304F", "ku"]], [["\u304F\u3061", "kuchi"]], "mouth", "\u53E3", "\u304F\u3061", "mouth", true],
  // ---- nature ----
  ["\u5C71", "nature", [["\u3055\u3093", "san"], ["\u305B\u3093", "sen"]], [["\u3084\u307E", "yama"]], "mountain", "\u5C71", "\u3084\u307E", "mountain"],
  ["\u5DDD", "nature", [["\u305B\u3093", "sen"]], [["\u304B\u308F", "kawa"]], "river", "\u5DDD", "\u304B\u308F", "river"],
  ["\u6C17", "nature", [["\u304D", "ki"], ["\u3051", "ke"]], [["\u3044\u304D", "iki"]], "spirit; air", "\u5143\u6C17", "\u3052\u3093\u304D", "energy; healthy"],
  ["\u5929", "nature", [["\u3066\u3093", "ten"]], [["\u3042\u307E\u3064", "amatsu"]], "heavens; sky", "\u5929\u6C17", "\u3066\u3093\u304D", "weather"],
  ["\u96E8", "nature", [["\u3046", "u"]], [["\u3042\u3081", "ame"], ["\u3042\u307E", "ama"]], "rain", "\u96E8", "\u3042\u3081", "rain"],
  ["\u7A7A", "nature", [["\u304F\u3046", "kuu"]], [["\u305D\u3089", "sora"], ["\u3059\u304F", "suku"], ["\u3042\u304F", "aku"], ["\u3080\u306A\u3057\u3044", "munashii"]], "sky; empty", "\u7A7A", "\u305D\u3089", "sky", true],
  // ---- places ----
  ["\u4E0A", "places", [["\u3058\u3087\u3046", "jou"], ["\u3057\u3087\u3046", "shou"], ["\u3057\u3083\u3093", "shan"]], [["\u3046\u3048", "ue"], ["\u304B\u307F", "kami"], ["\u3042\u3052\u308B", "ageru"], ["\u306E\u307C\u308B", "noboru"], ["\u305F\u3066\u307E\u3064\u308B", "tatematsuru"]], "up; above", "\u4E0A", "\u3046\u3048", "above; on"],
  ["\u4E0B", "places", [["\u304B", "ka"], ["\u3052", "ge"]], [["\u3057\u305F", "shita"], ["\u3057\u3082", "shimo"], ["\u3082\u3068", "moto"], ["\u3055\u3052\u308B", "sageru"], ["\u304F\u3060\u308B", "kudaru"], ["\u304A\u308D\u3059", "orosu"]], "down; below", "\u4E0B", "\u3057\u305F", "below; under"],
  ["\u4E2D", "places", [["\u3061\u3085\u3046", "chuu"]], [["\u306A\u304B", "naka"], ["\u3046\u3061", "uchi"], ["\u3042\u305F\u308B", "ataru"]], "middle; inside", "\u4E2D", "\u306A\u304B", "inside"],
  ["\u53F3", "places", [["\u3046", "u"], ["\u3086\u3046", "yuu"]], [["\u307F\u304E", "migi"]], "right", "\u53F3", "\u307F\u304E", "right"],
  ["\u5DE6", "places", [["\u3055", "sa"], ["\u3057\u3083", "sha"]], [["\u3072\u3060\u308A", "hidari"]], "left", "\u5DE6", "\u3072\u3060\u308A", "left"],
  ["\u524D", "places", [["\u305C\u3093", "zen"]], [["\u307E\u3048", "mae"]], "in front; before", "\u524D", "\u307E\u3048", "front"],
  ["\u5317", "places", [["\u307B\u304F", "hoku"]], [["\u304D\u305F", "kita"]], "north", "\u5317", "\u304D\u305F", "north"],
  ["\u5357", "places", [["\u306A\u3093", "nan"], ["\u306A", "na"]], [["\u307F\u306A\u307F", "minami"]], "south", "\u5357", "\u307F\u306A\u307F", "south"],
  ["\u6771", "places", [["\u3068\u3046", "tou"]], [["\u3072\u304C\u3057", "higashi"]], "east", "\u6771", "\u3072\u304C\u3057", "east"],
  ["\u897F", "places", [["\u305B\u3044", "sei"], ["\u3055\u3044", "sai"]], [["\u306B\u3057", "nishi"]], "west", "\u897F", "\u306B\u3057", "west"],
  ["\u5916", "places", [["\u304C\u3044", "gai"], ["\u3052", "ge"]], [["\u305D\u3068", "soto"], ["\u307B\u304B", "hoka"]], "outside", "\u5916", "\u305D\u3068", "outside"],
  ["\u5185", "places", [["\u306A\u3044", "nai"], ["\u3060\u3044", "dai"]], [["\u3046\u3061", "uchi"]], "inside", "\u5185\u5074", "\u3046\u3061\u304C\u308F", "inside", true],
  ["\u5BB6", "places", [["\u304B", "ka"], ["\u3051", "ke"]], [["\u3044\u3048", "ie"]], "house; home", "\u5BB6", "\u3044\u3048", "house", true],
  ["\u6821", "places", [["\u3053\u3046", "kou"]], [], "school", "\u5B66\u6821", "\u304C\u3063\u3053\u3046", "school"],
  ["\u99C5", "places", [["\u3048\u304D", "eki"]], [], "station", "\u99C5", "\u3048\u304D", "station", true],
  ["\u5E97", "places", [["\u3066\u3093", "ten"]], [["\u307F\u305B", "mise"]], "shop", "\u5E97", "\u307F\u305B", "store", true],
  ["\u793E", "places", [["\u3057\u3083", "sha"]], [], "company; shrine", "\u4F1A\u793E", "\u304B\u3044\u3057\u3083", "company", true],
  // ---- verbs-adjectives ----
  ["\u898B", "verbs-adjectives", [["\u3051\u3093", "ken"]], [["\u307F\u308B", "miru"], ["\u307F\u305B\u308B", "miseru"]], "to see", "\u898B\u308B", "\u307F\u308B", "to see"],
  ["\u805E", "verbs-adjectives", [["\u3076\u3093", "bun"], ["\u3082\u3093", "mon"]], [["\u304D\u304F", "kiku"]], "to hear; to ask", "\u805E\u304F", "\u304D\u304F", "to listen"],
  ["\u98DF", "verbs-adjectives", [["\u3057\u3087\u304F", "shoku"], ["\u3058\u304D", "jiki"]], [["\u305F\u3079\u308B", "taberu"], ["\u304F\u3046", "kuu"], ["\u306F\u3080", "hamu"]], "to eat; food", "\u98DF\u3079\u308B", "\u305F\u3079\u308B", "to eat"],
  ["\u98F2", "verbs-adjectives", [["\u3044\u3093", "in"]], [["\u306E\u3080", "nomu"]], "to drink", "\u98F2\u3080", "\u306E\u3080", "to drink", true],
  ["\u884C", "verbs-adjectives", [["\u3053\u3046", "kou"], ["\u304E\u3087\u3046", "gyou"], ["\u3042\u3093", "an"]], [["\u3044\u304F", "iku"], ["\u3086\u304F", "yuku"], ["\u304A\u3053\u306A\u3046", "okonau"]], "to go", "\u884C\u304F", "\u3044\u304F", "to go"],
  ["\u6765", "verbs-adjectives", [["\u3089\u3044", "rai"], ["\u305F\u3044", "tai"]], [["\u304F\u308B", "kuru"], ["\u304D\u305F\u308B", "kitaru"]], "to come", "\u6765\u308B", "\u304F\u308B", "to come"],
  ["\u5165", "verbs-adjectives", [["\u306B\u3085\u3046", "nyuu"]], [["\u3044\u308B", "iru"], ["\u306F\u3044\u308B", "hairu"]], "to enter", "\u5165\u308B", "\u306F\u3044\u308B", "to enter"],
  ["\u51FA", "verbs-adjectives", [["\u3057\u3085\u3064", "shutsu"], ["\u3059\u3044", "sui"]], [["\u3067\u308B", "deru"], ["\u3060\u3059", "dasu"], ["\u3044\u3067\u308B", "ideru"]], "to exit; to go out", "\u51FA\u308B", "\u3067\u308B", "to go out"],
  ["\u4F11", "verbs-adjectives", [["\u304D\u3085\u3046", "kyuu"]], [["\u3084\u3059\u3080", "yasumu"]], "to rest", "\u4F11\u3080", "\u3084\u3059\u3080", "to rest"],
  ["\u8A71", "verbs-adjectives", [["\u308F", "wa"]], [["\u306F\u306A\u3059", "hanasu"], ["\u306F\u306A\u3057", "hanashi"]], "to talk; story", "\u8A71\u3059", "\u306F\u306A\u3059", "to talk"],
  ["\u8AAD", "verbs-adjectives", [["\u3069\u304F", "doku"], ["\u3068\u304F", "toku"], ["\u3068\u3046", "tou"]], [["\u3088\u3080", "yomu"]], "to read", "\u8AAD\u3080", "\u3088\u3080", "to read"],
  ["\u66F8", "verbs-adjectives", [["\u3057\u3087", "sho"]], [["\u304B\u304F", "kaku"]], "to write", "\u66F8\u304F", "\u304B\u304F", "to write"],
  ["\u4F1A", "verbs-adjectives", [["\u304B\u3044", "kai"]], [["\u3042\u3046", "au"]], "to meet; association", "\u4F1A\u3046", "\u3042\u3046", "to meet", true],
  ["\u5E30", "verbs-adjectives", [["\u304D", "ki"]], [["\u304B\u3048\u308B", "kaeru"]], "to return", "\u5E30\u308B", "\u304B\u3048\u308B", "to go home", true],
  ["\u7ACB", "verbs-adjectives", [["\u308A\u3064", "ritsu"]], [["\u305F\u3064", "tatsu"]], "to stand", "\u7ACB\u3064", "\u305F\u3064", "to stand", true],
  ["\u8A00", "verbs-adjectives", [["\u3052\u3093", "gen"], ["\u3054\u3093", "gon"]], [["\u3044\u3046", "iu"]], "to say", "\u8A00\u3046", "\u3044\u3046", "to say", true],
  ["\u958B", "verbs-adjectives", [["\u304B\u3044", "kai"]], [["\u3042\u304F", "aku"], ["\u3042\u3051\u308B", "akeru"], ["\u3072\u3089\u304F", "hiraku"]], "to open", "\u958B\u304F", "\u3042\u304F", "to open", true],
  ["\u9589", "verbs-adjectives", [["\u3078\u3044", "hei"]], [["\u3068\u3058\u308B", "tojiru"], ["\u3057\u3081\u308B", "shimeru"]], "to close", "\u9589\u3081\u308B", "\u3057\u3081\u308B", "to close", true],
  ["\u9AD8", "verbs-adjectives", [["\u3053\u3046", "kou"]], [["\u305F\u304B\u3044", "takai"]], "high; expensive", "\u9AD8\u3044", "\u305F\u304B\u3044", "expensive"],
  ["\u9577", "verbs-adjectives", [["\u3061\u3087\u3046", "chou"]], [["\u306A\u304C\u3044", "nagai"], ["\u304A\u3055", "osa"]], "long", "\u9577\u3044", "\u306A\u304C\u3044", "long"],
  ["\u5C0F", "verbs-adjectives", [["\u3057\u3087\u3046", "shou"]], [["\u3061\u3044\u3055\u3044", "chiisai"]], "small", "\u5C0F\u3055\u3044", "\u3061\u3044\u3055\u3044", "small"],
  ["\u5927", "verbs-adjectives", [["\u3060\u3044", "dai"], ["\u305F\u3044", "tai"]], [["\u304A\u304A\u304D\u3044", "ookii"]], "big", "\u5927\u304D\u3044", "\u304A\u304A\u304D\u3044", "big"],
  ["\u767D", "verbs-adjectives", [["\u306F\u304F", "haku"], ["\u3073\u3083\u304F", "byaku"]], [["\u3057\u308D\u3044", "shiroi"]], "white", "\u767D\u3044", "\u3057\u308D\u3044", "white"],
  ["\u5B89", "verbs-adjectives", [["\u3042\u3093", "an"]], [["\u3084\u3059\u3044", "yasui"]], "cheap; safe", "\u5B89\u3044", "\u3084\u3059\u3044", "cheap", true],
  ["\u65B0", "verbs-adjectives", [["\u3057\u3093", "shin"]], [["\u3042\u305F\u3089\u3057\u3044", "atarashii"]], "new", "\u65B0\u3057\u3044", "\u3042\u305F\u3089\u3057\u3044", "new", true],
  ["\u53E4", "verbs-adjectives", [["\u3053", "ko"]], [["\u3075\u308B\u3044", "furui"]], "old", "\u53E4\u3044", "\u3075\u308B\u3044", "old", true],
  ["\u591A", "verbs-adjectives", [["\u305F", "ta"]], [["\u304A\u304A\u3044", "ooi"]], "many", "\u591A\u3044", "\u304A\u304A\u3044", "many", true],
  ["\u5C11", "verbs-adjectives", [["\u3057\u3087\u3046", "shou"]], [["\u3059\u304F\u306A\u3044", "sukunai"], ["\u3059\u3053\u3057", "sukoshi"]], "few; little", "\u5C11\u306A\u3044", "\u3059\u304F\u306A\u3044", "few", true],
  ["\u9ED2", "verbs-adjectives", [["\u3053\u304F", "koku"]], [["\u304F\u308D\u3044", "kuroi"]], "black", "\u9ED2\u3044", "\u304F\u308D\u3044", "black", true],
  ["\u8D64", "verbs-adjectives", [["\u305B\u304D", "seki"], ["\u3057\u3083\u304F", "shaku"]], [["\u3042\u304B\u3044", "akai"]], "red", "\u8D64\u3044", "\u3042\u304B\u3044", "red", true],
  ["\u9752", "verbs-adjectives", [["\u305B\u3044", "sei"], ["\u3057\u3087\u3046", "shou"]], [["\u3042\u304A\u3044", "aoi"]], "blue; green", "\u9752\u3044", "\u3042\u304A\u3044", "blue", true],
  // ---- core ----
  ["\u4F55", "core", [["\u304B", "ka"]], [["\u306A\u306B", "nani"], ["\u306A\u3093", "nan"]], "what", "\u4F55", "\u306A\u306B", "what"],
  ["\u8A9E", "core", [["\u3054", "go"]], [["\u304B\u305F\u308B", "kataru"]], "language; word", "\u65E5\u672C\u8A9E", "\u306B\u307B\u3093\u3054", "Japanese language"],
  ["\u56FD", "core", [["\u3053\u304F", "koku"]], [["\u304F\u306B", "kuni"]], "country", "\u56FD", "\u304F\u306B", "country"],
  ["\u540D", "core", [["\u3081\u3044", "mei"], ["\u307F\u3087\u3046", "myou"]], [["\u306A", "na"], ["\u306A\u307E\u3048", "namae"]], "name", "\u540D\u524D", "\u306A\u307E\u3048", "name"],
  ["\u672C", "core", [["\u307B\u3093", "hon"]], [["\u3082\u3068", "moto"]], "book; origin", "\u672C", "\u307B\u3093", "book"],
  ["\u8ECA", "core", [["\u3057\u3083", "sha"]], [["\u304F\u308B\u307E", "kuruma"]], "car; vehicle", "\u96FB\u8ECA", "\u3067\u3093\u3057\u3083", "train"],
  ["\u96FB", "core", [["\u3067\u3093", "den"]], [], "electricity", "\u96FB\u8ECA", "\u3067\u3093\u3057\u3083", "train"],
  ["\u5B66", "core", [["\u304C\u304F", "gaku"]], [["\u307E\u306A\u3076", "manabu"]], "study; learning", "\u5B66\u751F", "\u304C\u304F\u305B\u3044", "student"],
  ["\u4E8B", "core", [["\u3058", "ji"], ["\u305A", "zu"]], [["\u3053\u3068", "koto"]], "thing; matter", "\u98DF\u4E8B", "\u3057\u3087\u304F\u3058", "meal", true],
  ["\u5B57", "core", [["\u3058", "ji"]], [], "character; letter", "\u6F22\u5B57", "\u304B\u3093\u3058", "kanji", true],
  ["\u7D19", "core", [["\u3057", "shi"]], [["\u304B\u307F", "kami"]], "paper", "\u7D19", "\u304B\u307F", "paper", true],
  ["\u529B", "core", [["\u308A\u304D", "riki"], ["\u308A\u3087\u304F", "ryoku"]], [["\u3061\u304B\u3089", "chikara"]], "power; strength", "\u529B", "\u3061\u304B\u3089", "strength", true]
];
var KANJI_N5 = Object.freeze(
  SPECS3.map(([character, category, onyomi, kunyomi, meaning, word, reading, exampleMeaning, extra]) => ({
    character,
    category,
    onyomi: onyomi.map(([kana, romaji]) => r(kana, romaji)),
    kunyomi: kunyomi.map(([kana, romaji]) => r(kana, romaji)),
    meaning,
    example: { word, reading, meaning: exampleMeaning },
    ...extra ? { extra: true } : {}
  }))
);

// src/data/vocabOpposites.ts
var SPECS4 = [
  // ---- adjectives ----
  ["ookii", "\u5927\u304D\u3044", "\u304A\u304A\u304D\u3044", "ookii", "big; large", "chiisai", "adjectives"],
  ["chiisai", "\u5C0F\u3055\u3044", "\u3061\u3044\u3055\u3044", "chiisai", "small; little", "ookii", "adjectives"],
  ["atarashii", "\u65B0\u3057\u3044", "\u3042\u305F\u3089\u3057\u3044", "atarashii", "new", "furui", "adjectives"],
  ["furui", "\u53E4\u3044", "\u3075\u308B\u3044", "furui", "old (things)", "atarashii", "adjectives"],
  ["takai", "\u9AD8\u3044", "\u305F\u304B\u3044", "takai", "tall; high; expensive", "yasui", "adjectives", "\u9AD8\u3044 also means 'expensive' \u2014 the opposite depends on context."],
  ["yasui", "\u5B89\u3044", "\u3084\u3059\u3044", "yasui", "cheap; safe", "takai", "adjectives", "\u5B89\u3044 also means 'safe/peaceful'."],
  ["nagai", "\u9577\u3044", "\u306A\u304C\u3044", "nagai", "long", "mijikai", "adjectives"],
  ["mijikai", "\u77ED\u3044", "\u307F\u3058\u304B\u3044", "mijikai", "short (length)", "nagai", "adjectives"],
  ["ooi", "\u591A\u3044", "\u304A\u304A\u3044", "ooi", "many; much", "sukunai", "adjectives"],
  ["sukunai", "\u5C11\u306A\u3044", "\u3059\u304F\u306A\u3044", "sukunai", "few; little", "ooi", "adjectives"],
  ["akarui", "\u660E\u308B\u3044", "\u3042\u304B\u308B\u3044", "akarui", "bright; light", "kurai", "adjectives"],
  ["kurai", "\u6697\u3044", "\u304F\u3089\u3044", "kurai", "dark", "akarui", "adjectives"],
  ["hayai", "\u65E9\u3044", "\u306F\u3084\u3044", "hayai", "fast; early", "osoi", "adjectives", "\u65E9\u3044 also means 'early' (in time)."],
  ["osoi", "\u9045\u3044", "\u304A\u305D\u3044", "osoi", "slow; late", "hayai", "adjectives"],
  ["muzukashii", "\u96E3\u3057\u3044", "\u3080\u305A\u304B\u3057\u3044", "muzukashii", "difficult", "yasashii", "adjectives"],
  ["yasashii", "\u6613\u3057\u3044", "\u3084\u3055\u3057\u3044", "yasashii", "easy", "muzukashii", "adjectives"],
  ["atsui", "\u6691\u3044", "\u3042\u3064\u3044", "atsui", "hot (weather)", "samui", "adjectives", "\u6691\u3044 is weather heat; \u71B1\u3044 is touch/fever heat."],
  ["samui", "\u5BD2\u3044", "\u3055\u3080\u3044", "samui", "cold (weather)", "atsui", "adjectives", "\u5BD2\u3044 is for weather/air; \u51B7\u305F\u3044 for things you touch."],
  ["atsui-touch", "\u71B1\u3044", "\u3042\u3064\u3044", "atsui", "hot (to touch)", "tsumetai", "adjectives", "\u71B1\u3044 is for touching hot things or fever."],
  ["tsumetai", "\u51B7\u305F\u3044", "\u3064\u3081\u305F\u3044", "tsumetai", "cold (to touch)", "atsui-touch", "adjectives"],
  // ---- verbs ----
  ["akeru", "\u958B\u3051\u308B", "\u3042\u3051\u308B", "akeru", "to open", "shimeru", "verbs"],
  ["shimeru", "\u9589\u3081\u308B", "\u3057\u3081\u308B", "shimeru", "to close", "akeru", "verbs"],
  ["hairu", "\u5165\u308B", "\u306F\u3044\u308B", "hairu", "to enter", "deru", "verbs"],
  ["deru", "\u51FA\u308B", "\u3067\u308B", "deru", "to exit", "hairu", "verbs"],
  ["kau", "\u8CB7\u3046", "\u304B\u3046", "kau", "to buy", "uru", "verbs"],
  ["uru", "\u58F2\u308B", "\u3046\u308B", "uru", "to sell", "kau", "verbs"],
  ["tatsu", "\u7ACB\u3064", "\u305F\u3064", "tatsu", "to stand", "suwaru", "verbs"],
  ["suwaru", "\u5EA7\u308B", "\u3059\u308F\u308B", "suwaru", "to sit", "tatsu", "verbs"],
  // ---- directions & places ----
  ["ue", "\u4E0A", "\u3046\u3048", "ue", "above; up", "shita", "directions-places"],
  ["shita", "\u4E0B", "\u3057\u305F", "shita", "below; down", "ue", "directions-places"],
  ["migi", "\u53F3", "\u307F\u304E", "migi", "right", "hidari", "directions-places"],
  ["hidari", "\u5DE6", "\u3072\u3060\u308A", "hidari", "left", "migi", "directions-places"],
  ["mae", "\u524D", "\u307E\u3048", "mae", "front; before", "ushiro", "directions-places"],
  ["ushiro", "\u5F8C\u308D", "\u3046\u3057\u308D", "ushiro", "back; behind", "mae", "directions-places"]
];
var VOCAB_OPPOSITES = Object.freeze(
  SPECS4.map(([id, word, kana, romaji, english, oppositeId, category, note]) => ({
    id,
    word,
    kana,
    romaji,
    english,
    oppositeId,
    category,
    ...note ? { note } : {}
  }))
);
var VOCAB_OPPOSITE_CATEGORY_LABELS = {
  adjectives: "Adjectives",
  verbs: "Verbs",
  "directions-places": "Directions & places"
};

// src/game/logic.ts
function shuffle(items, random = Math.random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.min(index, Math.floor(random() * (index + 1)));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}
function normalizeRomaji(value) {
  return value.trim().toLowerCase();
}
var ROMAJI_SWAPS = [
  [/shi/g, "si"],
  [/si/g, "shi"],
  [/chi/g, "ti"],
  [/ti/g, "chi"],
  [/tsu/g, "tu"],
  [/tu/g, "tsu"],
  [/fu/g, "hu"],
  [/hu/g, "fu"],
  [/ji/g, "zi"],
  [/zi/g, "ji"],
  [/di/g, "ji"],
  [/sya/g, "sha"],
  [/sha/g, "sya"],
  [/syu/g, "shu"],
  [/shu/g, "syu"],
  [/syo/g, "sho"],
  [/sho/g, "syo"],
  [/tya/g, "cha"],
  [/cha/g, "tya"],
  [/tyu/g, "chu"],
  [/chu/g, "tyu"],
  [/tyo/g, "cho"],
  [/cho/g, "tyo"],
  [/zya/g, "ja"],
  [/ja/g, "zya"],
  [/zyu/g, "ju"],
  [/ju/g, "zyu"],
  [/zyo/g, "jo"],
  [/jo/g, "zyo"],
  [/dya/g, "ja"],
  [/wo/g, "o"]
];
var SOKUON = /([bcdfghjklmnpqrstvwxz])\1/g;
var SINGLE_BEFORE_VOWEL = /([bcdfghjklmnpqrstvwxz])(?=[aeiou])/g;
var MAX_VARIANTS = 32;
function romajiVariants(romaji) {
  const base = normalizeRomaji(romaji);
  if (!base) return [];
  const out = /* @__PURE__ */ new Set([base]);
  for (const [pattern, replacement] of ROMAJI_SWAPS) {
    const variant = base.replace(pattern, replacement);
    if (variant !== base) out.add(variant);
  }
  const snapshot = [...out];
  for (const value of snapshot) {
    for (const variant of [
      value.replace(/ou/g, "oo"),
      value.replace(/ou/g, "o"),
      value.replace(/oo/g, "ou"),
      value.replace(/oo/g, "o"),
      value.replace(/uu/g, "u"),
      value.replace(/ii/g, "i"),
      value.replace(SOKUON, "$1")
    ]) {
      if (variant && variant !== value) out.add(variant);
      if (out.size >= MAX_VARIANTS) return [...out];
    }
    const singles = [...value.matchAll(SINGLE_BEFORE_VOWEL)];
    for (const match of singles) {
      if (out.size >= MAX_VARIANTS) return [...out];
      const index = match.index ?? 0;
      if (value[index - 1] === match[1] || value[index + 1] === match[1]) continue;
      out.add(`${value.slice(0, index)}${match[1]}${value.slice(index)}`);
    }
  }
  return [...out];
}

// src/data/decks.ts
var KANA_SPEEDRUN_COUNT = 20;
var KANJI_SPEEDRUN_COUNT = 10;
var SPEEDRUN_QUESTION_COUNT = {
  hiragana: KANA_SPEEDRUN_COUNT,
  katakana: KANA_SPEEDRUN_COUNT,
  "kanji-n5": KANJI_SPEEDRUN_COUNT,
  "vocab-opposites": 20
};
var ALL_KANA_TYPES = [
  "basic",
  "dakuten",
  "handakuten",
  "yoon",
  "extended"
];
var KANA_POOL_TYPE_SET = new Set(ALL_KANA_TYPES);
function isKanaDeckId(deckId) {
  return deckId === "hiragana" || deckId === "katakana";
}
function kanaEntriesForTypes(deckId, types) {
  if (!isKanaDeckId(deckId)) return [];
  const entries = deckId === "hiragana" ? HIRAGANA_ENTRIES : KATAKANA_ENTRIES;
  const wanted = new Set(types);
  return entries.filter((entry) => entry.quiz && wanted.has(entry.type));
}
var DECKS = [
  {
    id: "hiragana",
    name: "Hiragana",
    nativeName: "\u3072\u3089\u304C\u306A",
    count: 112,
    quizCount: 112,
    colorToken: "--deck-hiragana",
    modes: ["study", "speedrun", "survival", "typeRomaji"],
    hasDakutenToggle: true,
    hasChallengeChoice: false
  },
  {
    id: "katakana",
    name: "Katakana",
    nativeName: "\u30AB\u30BF\u30AB\u30CA",
    count: 150,
    quizCount: 149,
    colorToken: "--deck-katakana",
    modes: ["study", "speedrun", "survival", "typeRomaji"],
    hasDakutenToggle: true,
    hasChallengeChoice: false
  },
  {
    id: "kanji-n5",
    name: "Kanji N5",
    nativeName: "\u6F22\u5B57 N5",
    count: KANJI_N5.length,
    quizCount: KANJI_N5.length,
    colorToken: "--deck-kanji",
    modes: ["study", "speedrun", "survival", "typeRomaji"],
    hasDakutenToggle: false,
    hasChallengeChoice: true
  },
  {
    id: "vocab-opposites",
    name: "Opposite Words",
    nativeName: "\u53CD\u610F\u8A9E",
    count: VOCAB_OPPOSITES.length,
    quizCount: VOCAB_OPPOSITES.length,
    colorToken: "--deck-vocab",
    modes: ["study", "speedrun", "survival"],
    hasDakutenToggle: false,
    hasChallengeChoice: false
  }
];
function getDeckEntries(deckId, kanaTypes = ALL_KANA_TYPES) {
  switch (deckId) {
    case "hiragana":
      return kanaEntriesForTypes(deckId, kanaTypes);
    case "katakana":
      return kanaEntriesForTypes(deckId, kanaTypes);
    case "kanji-n5":
      return KANJI_N5;
    case "vocab-opposites":
      return VOCAB_OPPOSITES;
  }
}
function isKanaEntry(entry) {
  return "accepted" in entry;
}
function kanaQuestion(entry, pool, choiceCount, random = Math.random) {
  const others = pool.filter((candidate) => candidate.id !== entry.id);
  const sameRow = new Set(others.filter((c) => c.row === entry.row).map((c) => c.id));
  const sameType = new Set(others.filter((c) => c.type === entry.type).map((c) => c.id));
  const tier = (c) => sameRow.has(c.id) ? 0 : sameType.has(c.id) ? 1 : 2;
  const distractors = shuffle(others, random).sort((a, b) => tier(a) - tier(b)).filter((c) => c.romaji !== entry.romaji).filter((c, index, arr) => arr.findIndex((x) => x.romaji === c.romaji) === index).slice(0, choiceCount - 1);
  const options = shuffle([entry.romaji, ...distractors.map((c) => c.romaji)], random);
  return {
    itemId: entry.id,
    prompt: entry.kana,
    speak: entry.kana,
    options,
    answerIndex: options.indexOf(entry.romaji),
    answerLabel: entry.romaji,
    itemLabel: entry.kana
  };
}
function kanjiAllReadings(entry) {
  return [...entry.onyomi, ...entry.kunyomi].map((reading) => reading.romaji);
}
function kanjiPrimaryReading(entry) {
  return (entry.kunyomi[0] ?? entry.onyomi[0])?.romaji ?? "";
}
function uniqueOptions(correct, candidates, limit) {
  const seen = /* @__PURE__ */ new Set([correct]);
  const picked = [];
  for (const candidate of candidates) {
    if (picked.length >= limit) break;
    if (!seen.has(candidate)) {
      seen.add(candidate);
      picked.push(candidate);
    }
  }
  return picked;
}
function readingCandidateTier(candidate) {
  return (candidate.sameCategory ? 0 : 2) + (candidate.compact ? 0 : 1);
}
function kanjiMeaningQuestion(entry, pool, choiceCount, random = Math.random) {
  const correct = entry.meaning;
  const sameCategory = shuffle(
    pool.filter((c) => c.character !== entry.character && c.category === entry.category).map((c) => c.meaning),
    random
  );
  const others = shuffle(
    pool.filter((c) => c.character !== entry.character && c.category !== entry.category).map((c) => c.meaning),
    random
  );
  const distractors = uniqueOptions(correct, [...sameCategory, ...others], choiceCount - 1);
  const options = shuffle([correct, ...distractors], random);
  return {
    itemId: entry.character,
    prompt: entry.character,
    promptHint: `Meaning of ${entry.example.word} (${entry.example.reading})`,
    speak: entry.example.word,
    options,
    answerIndex: options.indexOf(correct),
    answerLabel: correct,
    itemLabel: entry.character,
    kind: "meaning",
    revealKana: entry.example.reading
  };
}
function kanjiReadingTarget(entry) {
  const exampleKana = entry.example.reading;
  const byExample = [...entry.kunyomi, ...entry.onyomi].find((x) => x.kana === exampleKana);
  if (byExample) {
    return { reading: byExample, label: `Reading of ${entry.example.word}` };
  }
  if (entry.kunyomi.length > 0) {
    return { reading: entry.kunyomi[0], label: `Kunyomi of ${entry.character}` };
  }
  return { reading: entry.onyomi[0], label: `Onyomi of ${entry.character}` };
}
function romajiVariantSet(romaji) {
  return new Set(romajiVariants(romaji));
}
function kanjiReadingQuestion(entry, pool, choiceCount, random = Math.random) {
  const { reading: target, label } = kanjiReadingTarget(entry);
  const correct = target.romaji;
  const correctVariants = romajiVariantSet(correct);
  const ownReadings = new Set(kanjiAllReadings(entry));
  const candidates = pool.filter((c) => c.character !== entry.character).flatMap(
    (c) => [...c.onyomi, ...c.kunyomi].map((reading) => ({
      value: reading.romaji,
      sameCategory: c.category === entry.category,
      compact: reading.kana.length <= 3
    }))
  ).filter((candidate) => {
    if (candidate.value === correct || ownReadings.has(candidate.value)) return false;
    for (const variant of romajiVariantSet(candidate.value)) {
      if (correctVariants.has(variant)) return false;
    }
    return true;
  });
  const distractors = uniqueOptions(
    correct,
    shuffle(candidates, random).sort((a, b) => readingCandidateTier(a) - readingCandidateTier(b)).map((candidate) => candidate.value),
    choiceCount - 1
  );
  const options = shuffle([correct, ...distractors], random);
  return {
    itemId: entry.character,
    prompt: entry.character,
    promptHint: label,
    speak: entry.example.word,
    options,
    answerIndex: options.indexOf(correct),
    answerLabel: correct,
    itemLabel: entry.character,
    kind: "reading",
    accepted: [...correctVariants],
    revealKana: target.kana
  };
}
function kanjiQuestion(entry, pool, kind, choiceCount, random = Math.random) {
  return kind === "reading" ? kanjiReadingQuestion(entry, pool, choiceCount, random) : kanjiMeaningQuestion(entry, pool, choiceCount, random);
}
function vocabLabel(entry) {
  return `${entry.word} \u2014 ${entry.english}`;
}
function vocabOppositeQuestion(entry, pool, choiceCount, japanesePrompt, random = Math.random) {
  const opposite = pool.find((candidate) => candidate.id === entry.oppositeId);
  if (!opposite) throw new Error(`Missing opposite for vocab entry: ${entry.id}`);
  const others = pool.filter(
    (candidate) => candidate.id !== entry.id && candidate.id !== entry.oppositeId
  );
  const sameCategory = new Set(
    others.filter((c) => c.category === entry.category).map((c) => c.id)
  );
  const tier = (c) => sameCategory.has(c.id) ? 0 : 1;
  const distractors = uniqueOptions(
    vocabLabel(opposite),
    shuffle(others, random).sort((a, b) => tier(a) - tier(b)).map(vocabLabel),
    choiceCount - 1
  );
  const options = shuffle([vocabLabel(opposite), ...distractors], random);
  return {
    itemId: entry.id,
    prompt: japanesePrompt ? entry.word : entry.english,
    promptHint: japanesePrompt ? `${entry.english} (${entry.kana} \xB7 ${entry.romaji})` : VOCAB_OPPOSITE_CATEGORY_LABELS[entry.category],
    speak: entry.word,
    options,
    answerIndex: options.indexOf(vocabLabel(opposite)),
    answerLabel: vocabLabel(opposite),
    itemLabel: entry.word,
    revealKana: `${opposite.kana} \xB7 ${opposite.romaji}`
  };
}
function kanjiListeningQuestion(entry, pool, kind, choiceCount, random = Math.random) {
  const base = kanjiQuestion(entry, pool, kind, choiceCount, random);
  return {
    ...base,
    prompt: "\u{1F50A}",
    promptHint: kind === "reading" ? "Listen \u2014 pick the romaji" : "Listen \u2014 pick the meaning",
    listen: true
  };
}
function kanjiLevel(entry, levels) {
  return levels?.[entry.character] ?? 0;
}
function kanjiWeightedOrder(pool, levels, random) {
  return shuffle(pool, random).sort((a, b) => kanjiLevel(a, levels) - kanjiLevel(b, levels));
}
function vocabLevel(entry, levels) {
  return levels?.[entry.id] ?? 0;
}
function vocabWeightedOrder(pool, levels, random) {
  return shuffle(pool, random).sort((a, b) => vocabLevel(a, levels) - vocabLevel(b, levels));
}
function buildQuestions(options) {
  const {
    deckId,
    mode,
    challenge,
    kanaTypes = null,
    poolIds = null,
    questionKind = null,
    choiceCount = 4,
    masteryLevels = null,
    targetCount,
    listenKind = null,
    random = Math.random
  } = options;
  const idSet = poolIds ? new Set(poolIds) : null;
  if (deckId === "vocab-opposites") {
    const vocabPool = VOCAB_OPPOSITES.filter((entry) => !idSet || idSet.has(entry.id));
    const ordered2 = vocabWeightedOrder(vocabPool, masteryLevels, random);
    const count2 = mode === "speedrun" && !idSet ? SPEEDRUN_QUESTION_COUNT[deckId] : ordered2.length;
    let selected2 = ordered2.slice(0, count2);
    if (targetCount && idSet && ordered2.length > 0 && targetCount > selected2.length) {
      const cycled = [...selected2];
      while (cycled.length < targetCount) {
        cycled.push(...vocabWeightedOrder(vocabPool, masteryLevels, random));
      }
      selected2 = cycled.slice(0, targetCount).sort((a, b) => vocabLevel(a, masteryLevels) - vocabLevel(b, masteryLevels));
    }
    const distractorPool2 = VOCAB_OPPOSITES;
    return selected2.map(
      (entry, index) => vocabOppositeQuestion(entry, distractorPool2, choiceCount, index % 2 === 0, random)
    );
  }
  if (deckId !== "kanji-n5") {
    let kanaPool = getDeckEntries(deckId, kanaTypes ?? ALL_KANA_TYPES).filter(isKanaEntry);
    if (idSet) kanaPool = kanaPool.filter((entry) => idSet.has(entry.id));
    const shuffled = shuffle(kanaPool, random);
    const count2 = mode === "speedrun" && !idSet ? SPEEDRUN_QUESTION_COUNT[deckId] : shuffled.length;
    return shuffled.slice(0, count2).map((entry) => kanaQuestion(entry, kanaPool, choiceCount, random));
  }
  let kanjiPool = [...getDeckEntries(deckId)];
  if (idSet) kanjiPool = kanjiPool.filter((entry) => idSet.has(entry.character));
  const ordered = kanjiWeightedOrder(kanjiPool, masteryLevels, random);
  const count = mode === "speedrun" && !idSet ? SPEEDRUN_QUESTION_COUNT[deckId] : ordered.length;
  let selected = ordered.slice(0, count);
  if (targetCount && idSet && ordered.length > 0 && targetCount > selected.length) {
    const cycled = [...selected];
    while (cycled.length < targetCount) {
      cycled.push(...kanjiWeightedOrder(kanjiPool, masteryLevels, random));
    }
    selected = cycled.slice(0, targetCount).sort((a, b) => kanjiLevel(a, masteryLevels) - kanjiLevel(b, masteryLevels));
  }
  const distractorPool = getDeckEntries(deckId);
  if (challenge === "listening") {
    const fallback = questionKind === "reading" || questionKind === "meaning" ? questionKind : listenKind ?? "meaning";
    return selected.map((entry, index) => {
      const kind = questionKind === "mixed" ? index % 2 === 0 ? "meaning" : "reading" : fallback;
      return kanjiListeningQuestion(entry, distractorPool, kind, choiceCount, random);
    });
  }
  const baseKind = questionKind === "mixed" ? "meaning" : questionKind ?? challenge ?? "meaning";
  return selected.map((entry, index) => {
    const kind = questionKind === "mixed" ? index % 2 === 0 ? "meaning" : "reading" : baseKind;
    return kanjiQuestion(entry, distractorPool, kind, choiceCount, random);
  });
}

// src/data/typer.ts
function kanaTyperEntry(entry) {
  return {
    // id is keyed on the glyph, not entry.id: katakana オ and ヲ share
    // romaji "o" and would collide on `kata-o` (answers are keyed by id).
    id: `${entry.script}:${entry.kana}`,
    glyph: entry.kana,
    accepted: entry.accepted,
    canonical: entry.romaji,
    speak: entry.kana
  };
}
function kanjiTyperEntry(entry) {
  const accepted = [
    ...new Set(kanjiAllReadings(entry).flatMap((reading) => romajiVariants(reading)))
  ].filter((reading) => reading.length > 0);
  return {
    id: `kanji-${entry.character}`,
    glyph: entry.character,
    hint: entry.meaning,
    accepted,
    canonical: kanjiPrimaryReading(entry),
    speak: entry.example.word
  };
}

// src/game/mpQuestions.ts
var MP_DECK_IDS = ["hiragana", "katakana", "kanji-n5", "vocab-opposites"];
var MP_SPEEDRUN_COUNT = {
  hiragana: 20,
  katakana: 20,
  "kanji-n5": 10,
  "vocab-opposites": 20
};
function resolveMpQuestionCount(deckId, requested) {
  const max = MP_SPEEDRUN_COUNT[deckId];
  if (requested === 10 || requested === 20) return Math.min(requested, max);
  return max;
}
function isMpDeckId(value) {
  return typeof value === "string" && MP_DECK_IDS.includes(value);
}
var MP_PLAY_MODES = ["speedrun", "typeRomaji"];
function isMpPlayMode(value) {
  return typeof value === "string" && MP_PLAY_MODES.includes(value);
}
var MP_KANA_TYPES = ["basic", "dakuten", "handakuten", "yoon", "extended"];
var MP_KANA_TYPE_LABELS = {
  basic: "Basic kana",
  dakuten: "Dakuten (\u309B)",
  handakuten: "Handakuten (\u309C)",
  yoon: "Y\u014Don (\u304D\u3083\u2026)",
  extended: "Extended (\u30C6\u30A3\u2026)"
};
function isMpKanaType(value) {
  return typeof value === "string" && MP_KANA_TYPES.includes(value);
}
var MP_KANA_ROWS = [
  "a",
  "ka",
  "sa",
  "ta",
  "na",
  "ha",
  "ma",
  "ya",
  "ra",
  "wa",
  "n"
];
var MP_KANA_ROW_LABELS = {
  a: "Vowels (a)",
  ka: "K row",
  sa: "S row",
  ta: "T row",
  na: "N row",
  ha: "H row",
  ma: "M row",
  ya: "Y row",
  ra: "R row",
  wa: "W row",
  n: "N (\u3093)"
};
function isMpKanaRow(value) {
  return typeof value === "string" && MP_KANA_ROWS.includes(value);
}
var MP_MODE_LABELS = {
  speedrun: "Speedrun Quiz",
  typeRomaji: "Type Romaji"
};
function mpModeLabel(mode) {
  return isMpPlayMode(mode) ? MP_MODE_LABELS[mode] : MP_MODE_LABELS.speedrun;
}
function describeMpContent(deckId, content) {
  if (!isMpDeckId(deckId)) return null;
  const cfg = content ?? {};
  if (deckId === "hiragana" || deckId === "katakana") {
    const parts = [];
    if (cfg.kanaTypes?.length) {
      const all = MP_KANA_TYPES.every((t) => cfg.kanaTypes.includes(t));
      if (!all) parts.push(cfg.kanaTypes.map((t) => MP_KANA_TYPE_LABELS[t]).join(" + "));
    }
    if (cfg.kanaRows?.length) {
      parts.push(
        `rows: ${cfg.kanaRows.map((r2) => MP_KANA_ROW_LABELS[r2] ?? r2).join(", ")}`
      );
    }
    return parts.length > 0 ? parts.join(" \xB7 ") : null;
  }
  if (deckId === "kanji-n5" && cfg.kanjiIds?.length) {
    const total = mpPoolSize(deckId, null);
    if (cfg.kanjiIds.length >= total) return null;
    return `${cfg.kanjiIds.length} kanji`;
  }
  return null;
}
var MAX_KANJI_SELECTION = 200;
var KANJI_ID_SET = new Set(KANJI_N5.map((entry) => entry.character));
function isMpKanjiId(value) {
  return typeof value === "string" && KANJI_ID_SET.has(value);
}
function normalizeMpContent(raw) {
  if (!raw || typeof raw !== "object") return {};
  const r2 = raw;
  const out = {};
  if (Array.isArray(r2.kanaTypes)) {
    const types = [...new Set(r2.kanaTypes.filter(isMpKanaType))];
    if (types.length > 0) out.kanaTypes = types;
  }
  if (Array.isArray(r2.kanaRows)) {
    const rows = [...new Set(r2.kanaRows.filter(isMpKanaRow))];
    if (rows.length > 0) out.kanaRows = rows;
  }
  if (Array.isArray(r2.kanjiIds)) {
    const ids = [...new Set(r2.kanjiIds.filter(isMpKanjiId))].slice(0, MAX_KANJI_SELECTION);
    if (ids.length > 0) out.kanjiIds = ids;
  }
  return out;
}
function kanaEntriesFor(deckId) {
  if (deckId === "hiragana") return HIRAGANA_ENTRIES;
  if (deckId === "katakana") return KATAKANA_ENTRIES;
  return [];
}
function isKanaDeck(deckId) {
  return deckId === "hiragana" || deckId === "katakana";
}
function kanaPoolFiltered(deckId, content) {
  const cfg = content ?? {};
  const wantedTypes = cfg.kanaTypes?.length ? new Set(cfg.kanaTypes) : null;
  const wantedRows = cfg.kanaRows?.length ? new Set(cfg.kanaRows) : null;
  return kanaEntriesFor(deckId).filter(
    (entry) => entry.quiz && (!wantedTypes || wantedTypes.has(entry.type)) && (!wantedRows || entry.row !== null && wantedRows.has(entry.row))
  );
}
function mpPoolIds(deckId, content) {
  const cfg = content ?? {};
  if (isKanaDeck(deckId) && (cfg.kanaTypes || cfg.kanaRows)) {
    return kanaPoolFiltered(deckId, content).map((entry) => entry.id);
  }
  if (deckId === "kanji-n5" && cfg.kanjiIds && cfg.kanjiIds.length > 0) {
    const wanted = new Set(cfg.kanjiIds.filter(isMpKanjiId));
    if (wanted.size === 0) return null;
    return KANJI_N5.filter((entry) => wanted.has(entry.character)).map((entry) => entry.character);
  }
  return null;
}
function mpPoolSize(deckId, content) {
  const ids = mpPoolIds(deckId, content);
  if (ids) return ids.length;
  if (isKanaDeck(deckId)) return kanaEntriesFor(deckId).filter((e) => e.quiz).length;
  if (deckId === "kanji-n5") return KANJI_N5.length;
  if (deckId === "vocab-opposites") return VOCAB_OPPOSITES.length;
  return 0;
}
function mpDeckSupportsTypeRomaji(deckId) {
  return deckId === "hiragana" || deckId === "katakana" || deckId === "kanji-n5";
}
function hashSeed(seed) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function buildMpQuestions(deckId, seed, questionCount, content) {
  const rng = mulberry32(hashSeed(seed));
  const poolIds = mpPoolIds(deckId, content);
  const questions = buildQuestions({
    deckId,
    mode: "speedrun",
    challenge: null,
    kanaTypes: null,
    poolIds,
    questionKind: null,
    choiceCount: 4,
    masteryLevels: null,
    listenKind: null,
    random: rng
  });
  const count = resolveMpQuestionCount(deckId, questionCount);
  return questions.slice(0, count);
}
function resolveMpEffectiveCount(deckId, content, requested) {
  const pool = mpPoolSize(deckId, content);
  if (pool <= 0) return 0;
  return Math.min(resolveMpQuestionCount(deckId, requested), pool);
}
function kanaTyperEntries(deckId, content) {
  return kanaPoolFiltered(deckId, content).map(kanaTyperEntry).filter((entry) => entry.accepted.length > 0);
}
function kanjiTyperEntries(content) {
  const cfg = content ?? {};
  const wanted = cfg.kanjiIds?.length ? new Set(cfg.kanjiIds.filter(isMpKanjiId)) : null;
  return KANJI_N5.filter((entry) => !wanted || wanted.has(entry.character)).map(kanjiTyperEntry).filter((entry) => entry.accepted.length > 0);
}
function mpTypeRomajiPoolSize(deckId, content) {
  if (deckId === "kanji-n5") return kanjiTyperEntries(content).length;
  if (isKanaDeck(deckId)) return kanaTyperEntries(deckId, content).length;
  return 0;
}
function mpNativeItemId(deckId, entry) {
  if (deckId === "kanji-n5") return entry.glyph;
  const match = kanaEntriesFor(deckId).find((e) => e.kana === entry.glyph);
  return match?.id ?? entry.id;
}
function mpTypePrompt(deckId) {
  return deckId === "kanji-n5" ? "Type one valid reading" : "Type the romaji";
}
function buildMpTypeQuestions(deckId, seed, questionCount, content) {
  const rng = mulberry32(hashSeed(seed));
  const entries = deckId === "kanji-n5" ? kanjiTyperEntries(content) : isKanaDeck(deckId) ? kanaTyperEntries(deckId, content) : [];
  const count = Math.min(questionCount ?? entries.length, entries.length);
  const typePrompt = mpTypePrompt(deckId);
  return shuffle(entries, rng).slice(0, count).map((entry) => ({
    itemId: mpNativeItemId(deckId, entry),
    prompt: entry.glyph,
    ...entry.hint ? { promptHint: entry.hint } : {},
    ...entry.speak ? { speak: entry.speak } : {},
    options: [],
    answerIndex: -1,
    answerLabel: entry.canonical,
    itemLabel: entry.glyph,
    typePrompt,
    freeTextAccepted: entry.accepted,
    freeTextCanonical: entry.canonical
  }));
}
function toMpPublicQuestion(q) {
  const out = {
    itemId: q.itemId,
    prompt: q.prompt,
    options: [...q.options],
    itemLabel: q.itemLabel
  };
  if (q.promptHint !== void 0) out.promptHint = q.promptHint;
  if (q.speak !== void 0) out.speak = q.speak;
  if (q.kind !== void 0) out.kind = q.kind;
  if (q.listen !== void 0) out.listen = q.listen;
  if (q.originDeckId !== void 0) out.originDeckId = q.originDeckId;
  if (q.typePrompt !== void 0) out.typePrompt = q.typePrompt;
  return out;
}
function normalizeMpQuestions(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const r2 = item;
    if (typeof r2.itemId !== "string" || typeof r2.prompt !== "string") return null;
    if (!Array.isArray(r2.options) || r2.options.some((o) => typeof o !== "string")) {
      return null;
    }
    const q = {
      itemId: r2.itemId,
      prompt: r2.prompt,
      options: r2.options,
      itemLabel: typeof r2.itemLabel === "string" ? r2.itemLabel : r2.itemId
    };
    if (typeof r2.promptHint === "string") q.promptHint = r2.promptHint;
    if (typeof r2.speak === "string") q.speak = r2.speak;
    if (typeof r2.kind === "string") q.kind = r2.kind;
    if (r2.listen === true) q.listen = true;
    if (typeof r2.originDeckId === "string" && isMpDeckId(r2.originDeckId)) {
      q.originDeckId = r2.originDeckId;
    }
    if (typeof r2.typePrompt === "string") q.typePrompt = r2.typePrompt;
    out.push(q);
  }
  return out;
}
function resolveMatchQuestions(match) {
  if (Array.isArray(match.questions) && match.questions.length > 0) {
    return match.questions;
  }
  if (!match.seed) return [];
  const deckId = isMpDeckId(match.settings.deckId) ? match.settings.deckId : "hiragana";
  if (match.settings.mode === "typeRomaji" && mpDeckSupportsTypeRomaji(deckId)) {
    return buildMpTypeQuestions(
      deckId,
      match.seed,
      match.questionCount,
      match.settings.content
    ).map(toMpPublicQuestion);
  }
  return buildMpQuestions(deckId, match.seed, match.questionCount, match.settings.content).map(
    toMpPublicQuestion
  );
}
export {
  MP_DECK_IDS,
  MP_KANA_ROWS,
  MP_KANA_ROW_LABELS,
  MP_KANA_TYPES,
  MP_KANA_TYPE_LABELS,
  MP_MODE_LABELS,
  MP_PLAY_MODES,
  MP_SPEEDRUN_COUNT,
  buildMpQuestions,
  buildMpTypeQuestions,
  describeMpContent,
  hashSeed,
  isMpDeckId,
  isMpKanaRow,
  isMpKanaType,
  isMpKanjiId,
  isMpPlayMode,
  mpDeckSupportsTypeRomaji,
  mpModeLabel,
  mpPoolIds,
  mpPoolSize,
  mpTypeRomajiPoolSize,
  mulberry32,
  normalizeMpContent,
  normalizeMpQuestions,
  resolveMatchQuestions,
  resolveMpEffectiveCount,
  resolveMpQuestionCount,
  toMpPublicQuestion
};
