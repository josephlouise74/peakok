import type { VocabOppositeCategory, VocabOppositeEntry } from "../types";

// Antonym pairs for the "Opposite Words" deck: 17 N5-level pairs, each entry
// pointing at its partner via `oppositeId`. Questions ask for the opposite —
// the true partner is always the answer and is excluded from distractors.
//
// Romaji follows the repo convention: long vowels are doubled
// (ookii, chiisai, atarashii, kyuu).
//
// Near-homophone trap: 暑い and 熱い are both "atsui" — ids split as
// `atsui` (weather) and `atsui-touch` (to touch / fever).

type Spec = readonly [
  id: string,
  word: string,
  kana: string,
  romaji: string,
  english: string,
  oppositeId: string,
  category: VocabOppositeCategory,
  note?: string,
];

const SPECS: readonly Spec[] = [
  // ---- adjectives ----
  ["ookii", "大きい", "おおきい", "ookii", "big; large", "chiisai", "adjectives"],
  ["chiisai", "小さい", "ちいさい", "chiisai", "small; little", "ookii", "adjectives"],
  ["atarashii", "新しい", "あたらしい", "atarashii", "new", "furui", "adjectives"],
  ["furui", "古い", "ふるい", "furui", "old (things)", "atarashii", "adjectives"],
  ["takai", "高い", "たかい", "takai", "tall; high; expensive", "yasui", "adjectives", "高い also means 'expensive' — the opposite depends on context."],
  ["yasui", "安い", "やすい", "yasui", "cheap; safe", "takai", "adjectives", "安い also means 'safe/peaceful'."],
  ["nagai", "長い", "ながい", "nagai", "long", "mijikai", "adjectives"],
  ["mijikai", "短い", "みじかい", "mijikai", "short (length)", "nagai", "adjectives"],
  ["ooi", "多い", "おおい", "ooi", "many; much", "sukunai", "adjectives"],
  ["sukunai", "少ない", "すくない", "sukunai", "few; little", "ooi", "adjectives"],
  ["akarui", "明るい", "あかるい", "akarui", "bright; light", "kurai", "adjectives"],
  ["kurai", "暗い", "くらい", "kurai", "dark", "akarui", "adjectives"],
  ["hayai", "早い", "はやい", "hayai", "fast; early", "osoi", "adjectives", "早い also means 'early' (in time)."],
  ["osoi", "遅い", "おそい", "osoi", "slow; late", "hayai", "adjectives"],
  ["muzukashii", "難しい", "むずかしい", "muzukashii", "difficult", "yasashii", "adjectives"],
  ["yasashii", "易しい", "やさしい", "yasashii", "easy", "muzukashii", "adjectives"],
  ["atsui", "暑い", "あつい", "atsui", "hot (weather)", "samui", "adjectives", "暑い is weather heat; 熱い is touch/fever heat."],
  ["samui", "寒い", "さむい", "samui", "cold (weather)", "atsui", "adjectives", "寒い is for weather/air; 冷たい for things you touch."],
  ["atsui-touch", "熱い", "あつい", "atsui", "hot (to touch)", "tsumetai", "adjectives", "熱い is for touching hot things or fever."],
  ["tsumetai", "冷たい", "つめたい", "tsumetai", "cold (to touch)", "atsui-touch", "adjectives"],
  // ---- verbs ----
  ["akeru", "開ける", "あける", "akeru", "to open", "shimeru", "verbs"],
  ["shimeru", "閉める", "しめる", "shimeru", "to close", "akeru", "verbs"],
  ["hairu", "入る", "はいる", "hairu", "to enter", "deru", "verbs"],
  ["deru", "出る", "でる", "deru", "to exit", "hairu", "verbs"],
  ["kau", "買う", "かう", "kau", "to buy", "uru", "verbs"],
  ["uru", "売る", "うる", "uru", "to sell", "kau", "verbs"],
  ["tatsu", "立つ", "たつ", "tatsu", "to stand", "suwaru", "verbs"],
  ["suwaru", "座る", "すわる", "suwaru", "to sit", "tatsu", "verbs"],
  // ---- directions & places ----
  ["ue", "上", "うえ", "ue", "above; up", "shita", "directions-places"],
  ["shita", "下", "した", "shita", "below; down", "ue", "directions-places"],
  ["migi", "右", "みぎ", "migi", "right", "hidari", "directions-places"],
  ["hidari", "左", "ひだり", "hidari", "left", "migi", "directions-places"],
  ["mae", "前", "まえ", "mae", "front; before", "ushiro", "directions-places"],
  ["ushiro", "後ろ", "うしろ", "ushiro", "back; behind", "mae", "directions-places"],
];

export const VOCAB_OPPOSITES: readonly VocabOppositeEntry[] = Object.freeze(
  SPECS.map(([id, word, kana, romaji, english, oppositeId, category, note]) => ({
    id,
    word,
    kana,
    romaji,
    english,
    oppositeId,
    category,
    ...(note ? { note } : {}),
  })),
);

export const VOCAB_OPPOSITE_CATEGORIES: readonly VocabOppositeCategory[] = [
  "adjectives",
  "verbs",
  "directions-places",
];

export const VOCAB_OPPOSITE_CATEGORY_LABELS: Record<VocabOppositeCategory, string> = {
  adjectives: "Adjectives",
  verbs: "Verbs",
  "directions-places": "Directions & places",
};

export function getVocabOppositeById(id: string): VocabOppositeEntry | undefined {
  return VOCAB_OPPOSITES.find((entry) => entry.id === id);
}

export function getVocabByCategory(category: VocabOppositeCategory): readonly VocabOppositeEntry[] {
  return VOCAB_OPPOSITES.filter((entry) => entry.category === category);
}
