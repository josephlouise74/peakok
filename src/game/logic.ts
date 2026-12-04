import type { DeckId } from "../types";

/** Per-deck countdown for "Type the Romaji" (seconds). */
export const TYPE_ROMAJI_SECONDS_BY_DECK: Record<DeckId, number> = {
  hiragana: 180,
  katakana: 180,
  "kanji-n5": 360,
};

export function typeRomajiSeconds(deckId: DeckId): number {
  return TYPE_ROMAJI_SECONDS_BY_DECK[deckId];
}
export const TYPE_ROMAJI_COLUMNS = 4;
export const TYPE_ROMAJI_COMPACT_COLUMNS = 2;

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.min(index, Math.floor(random() * (index + 1)));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function formatMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  return `${minutes}:${seconds.toString().padStart(2, "0")}.${tenths}`;
}

export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${remainder.toString().padStart(2, "0")}`;
}

export function normalizeRomaji(value: string): string {
  return value.trim().toLowerCase();
}

export function isAcceptedRomajiAnswer(entry: { accepted: readonly string[] }, value: string): boolean {
  const normalized = normalizeRomaji(value);
  return normalized.length > 0 && entry.accepted.includes(normalized);
}

export function nextUnansweredIndex<T extends { id: string }>(
  order: readonly T[],
  answers: Record<string, string>,
  fromIndex: number,
  direction: 1 | -1 = 1,
): number | null {
  const length = order.length;
  if (length === 0) return null;
  for (let offset = 1; offset <= length; offset += 1) {
    const index = (((fromIndex + direction * offset) % length) + length) % length;
    if (!answers[order[index].id]) return index;
  }
  return null;
}

/** Split an ordered list into `columnCount` columns filled column-by-column.
 *  Each column holds up to ceil(n / columnCount) rows, so the last column(s)
 *  end up shorter (46 entries / 4 columns → 12, 12, 12, 10). */
export function columnsForOrder<T>(order: readonly T[], columnCount: number): T[][] {
  if (order.length === 0 || columnCount < 1) return [];
  const rowsPerColumn = Math.ceil(order.length / columnCount);
  const columns: T[][] = [];
  for (let start = 0; start < order.length; start += rowsPerColumn) {
    columns.push(order.slice(start, start + rowsPerColumn));
  }
  return columns;
}

export function scoreForAnswers(answers: Record<string, string>): number {
  return Object.keys(answers).length;
}

export function timeUsedSeconds(secondsLeft: number, totalSeconds: number): number {
  return Math.max(0, totalSeconds - secondsLeft);
}
