import type { HiraganaEntry } from "../types";

type EntrySpec = readonly [kana: string, romaji: string, accepted?: readonly string[]];

const SPECS: readonly EntrySpec[] = [
  ["あ", "a"], ["い", "i"], ["う", "u"], ["え", "e"], ["お", "o"],
  ["か", "ka"], ["き", "ki"], ["く", "ku"], ["け", "ke"], ["こ", "ko"],
  ["さ", "sa"], ["し", "shi", ["shi", "si"]], ["す", "su"], ["せ", "se"], ["そ", "so"],
  ["た", "ta"], ["ち", "chi", ["chi", "ti"]], ["つ", "tsu", ["tsu", "tu"]], ["て", "te"], ["と", "to"],
  ["な", "na"], ["に", "ni"], ["ぬ", "nu"], ["ね", "ne"], ["の", "no"],
  ["は", "ha"], ["ひ", "hi"], ["ふ", "fu", ["fu", "hu"]], ["へ", "he"], ["ほ", "ho"],
  ["ま", "ma"], ["み", "mi"], ["む", "mu"], ["め", "me"], ["も", "mo"],
  ["や", "ya"], ["ゆ", "yu"], ["よ", "yo"],
  ["ら", "ra"], ["り", "ri"], ["る", "ru"], ["れ", "re"], ["ろ", "ro"],
  ["わ", "wa"], ["を", "wo", ["wo", "o"]],
  ["ん", "n", ["n", "nn"]],
];

function toEntry([kana, romaji, accepted]: EntrySpec): HiraganaEntry {
  return {
    id: kana,
    kana,
    romaji,
    accepted: accepted ?? [romaji],
  };
}

export const HIRAGANA_ENTRIES: readonly HiraganaEntry[] = Object.freeze(SPECS.map(toEntry));
