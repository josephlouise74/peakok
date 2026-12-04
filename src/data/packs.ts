import { KANJI_N5 } from "./kanjiN5";
import { isKanjiMastered, MASTERED_LEVEL } from "../game/mastery";
import type { KanjiItemMastery, PackSize, SurvivalPoolChoice } from "../types";

export const PACK_SIZE_OPTIONS: readonly PackSize[] = [10, 20, 25];
export const DEFAULT_PACK_SIZE: PackSize = 20;
export const PACK_UNLOCK_RATIO = 0.8;
export { MASTERED_LEVEL };

/** Beginner-friendly teaching order for the 80 core JLPT Sensei kanji:
 *  numbers → days/time → people → directions/nature → verbs/adjectives →
 *  core vocabulary. Extra kanji (tagged `extra`) are appended after the
 *  core list in dataset order so N4 kanji can slot in later. */
const PACK_ORDER: readonly string[] = [
  // numbers
  "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "百", "千", "万", "円",
  // days & time
  "日", "月", "年", "火", "水", "木", "金", "土", "曜", "時", "分", "半", "週", "今", "毎", "午", "前", "後", "間",
  // people & life
  "人", "子", "女", "男", "父", "母", "友", "先", "生", "名", "何",
  // directions & nature
  "上", "下", "中", "左", "右", "東", "西", "南", "北", "外", "内", "山", "川", "天", "雨", "気", "空",
  // verbs & adjectives
  "見", "聞", "言", "話", "読", "書", "食", "飲", "行", "来", "入", "出", "立", "会", "帰", "休", "開", "閉", "分", "高", "長", "小", "大", "白", "黒", "赤", "青", "新", "古", "安", "多", "少", "早", "晩",
  // core
  "国", "本", "車", "電", "校", "駅", "店", "社", "家", "学", "語", "字", "紙", "事", "力", "手", "足", "目", "耳", "口",
];

export interface KanjiPack {
  index: number;
  name: string;
  characters: readonly string[];
}

function packOrder(): readonly string[] {
  const position = new Map<string, number>();
  PACK_ORDER.forEach((char, index) => position.set(char, index));
  // extras (and any kanji not in PACK_ORDER) keep dataset order after core
  let extraIndex = PACK_ORDER.length;
  for (const entry of KANJI_N5) {
    if (!position.has(entry.character)) position.set(entry.character, extraIndex++);
  }
  return [...KANJI_N5]
    .sort((a, b) => (position.get(a.character) ?? 0) - (position.get(b.character) ?? 0))
    .map((entry) => entry.character);
}

const ORDERED_CHARACTERS = packOrder();

export function buildPacks(packSize: PackSize): readonly KanjiPack[] {
  const packs: KanjiPack[] = [];
  for (let start = 0; start < ORDERED_CHARACTERS.length; start += packSize) {
    const characters = ORDERED_CHARACTERS.slice(start, start + packSize);
    packs.push({
      index: packs.length,
      name: `Pack ${packs.length + 1}`,
      characters,
    });
  }
  return packs;
}

export function packMasteredCount(
  characters: readonly string[],
  mastery: Readonly<Record<string, KanjiItemMastery>> | undefined,
): number {
  return characters.filter((char) => isKanjiMastered(mastery?.[char])).length;
}

/** Pack N is unlocked when every earlier pack reached PACK_UNLOCK_RATIO
 *  of its kanji at combined mastery level >= MASTERED_LEVEL. */
export function isPackUnlocked(
  packs: readonly KanjiPack[],
  index: number,
  mastery: Readonly<Record<string, KanjiItemMastery>> | undefined,
): boolean {
  if (index <= 0) return true;
  for (let i = 0; i < index; i++) {
    const pack = packs[i];
    const mastered = packMasteredCount(pack.characters, mastery);
    if (mastered / pack.characters.length < PACK_UNLOCK_RATIO) return false;
  }
  return true;
}

/** Characters in every currently-unlocked pack ("All unlocked" pool). */
export function unlockedKanjiIds(
  packs: readonly KanjiPack[],
  mastery: Readonly<Record<string, KanjiItemMastery>> | undefined,
): string[] {
  const ids: string[] = [];
  for (const pack of packs) {
    if (!isPackUnlocked(packs, pack.index, mastery)) break;
    ids.push(...pack.characters);
  }
  return ids;
}

/** Resolve a pack index (or null = all unlocked) to kanji characters. */
export function packPoolIds(
  packs: readonly KanjiPack[],
  index: number | null,
  mastery: Readonly<Record<string, KanjiItemMastery>> | undefined,
): string[] {
  if (index === null) return unlockedKanjiIds(packs, mastery);
  const pack = packs[index];
  return pack && isPackUnlocked(packs, index, mastery) ? [...pack.characters] : [];
}

// ---- level-map variants -------------------------------------------------
// The reducer only holds combined mastery *levels* (0-4) per character
// (kanjiCombinedLevel = min of the two kinds), which is enough for unlock
// checks: mastered <=> level >= MASTERED_LEVEL.

export function packMasteredCountByLevels(
  characters: readonly string[],
  levels: Readonly<Record<string, number>> | undefined,
): number {
  return characters.filter((char) => (levels?.[char] ?? 0) >= MASTERED_LEVEL).length;
}

export function isPackUnlockedByLevels(
  packs: readonly KanjiPack[],
  index: number,
  levels: Readonly<Record<string, number>> | undefined,
): boolean {
  if (index <= 0) return true;
  for (let i = 0; i < index; i++) {
    const pack = packs[i];
    if (packMasteredCountByLevels(pack.characters, levels) / pack.characters.length < PACK_UNLOCK_RATIO) {
      return false;
    }
  }
  return true;
}

export function unlockedKanjiIdsByLevels(
  packs: readonly KanjiPack[],
  levels: Readonly<Record<string, number>> | undefined,
): string[] {
  const ids: string[] = [];
  for (const pack of packs) {
    if (!isPackUnlockedByLevels(packs, pack.index, levels)) break;
    ids.push(...pack.characters);
  }
  return ids;
}

/** Characters across packs `from..to` inclusive, skipping locked packs. */
export function packRangeIds(
  packs: readonly KanjiPack[],
  from: number,
  to: number,
  levels: Readonly<Record<string, number>> | undefined,
): string[] {
  const ids: string[] = [];
  const last = Math.min(to, packs.length - 1);
  for (let i = Math.max(0, from); i <= last; i++) {
    if (!isPackUnlockedByLevels(packs, i, levels)) continue;
    ids.push(...packs[i].characters);
  }
  return ids;
}

export interface SurvivalPoolContext {
  packs: readonly KanjiPack[];
  /** combined mastery level per kanji character */
  levels: Readonly<Record<string, number>>;
  selectedPack: number | null;
  customFrom: number;
  customTo: number;
  /** kanji characters due for review (weak pool); empty = none */
  weakIds: readonly string[];
  /** live custom study-set selection for the "mySet" pool choice */
  customSelection?: readonly string[];
}

/** Resolve a survival pool choice to kanji characters. Locked packs never
 *  contribute; empty results fall back to all unlocked kanji. */
export function resolveSurvivalPool(
  choice: SurvivalPoolChoice,
  ctx: SurvivalPoolContext,
): string[] {
  let ids: string[] = [];
  switch (choice) {
    case "currentPack": {
      const index = ctx.selectedPack;
      if (index !== null && isPackUnlockedByLevels(ctx.packs, index, ctx.levels)) {
        ids = [...ctx.packs[index].characters];
      }
      break;
    }
    case "allUnlocked":
      ids = unlockedKanjiIdsByLevels(ctx.packs, ctx.levels);
      break;
    case "custom":
      ids = packRangeIds(ctx.packs, ctx.customFrom, ctx.customTo, ctx.levels);
      break;
    case "weak":
      ids = [...ctx.weakIds];
      break;
    case "mySet":
      // hand-picked kanji bypass pack locks intentionally; empty selection
      // returns [] so the round simply never starts (option disabled upstream)
      return [...(ctx.customSelection ?? [])];
  }
  return ids.length > 0 ? ids : unlockedKanjiIdsByLevels(ctx.packs, ctx.levels);
}
