import type { HiraganaEntry } from "../types";

export const QUIZ_SECONDS = 180;

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.min(index, Math.floor(random() * (index + 1)));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function createSeededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizeRomaji(value: string): string {
  return value.trim().toLowerCase();
}

export function isAcceptedAnswer(entry: HiraganaEntry, value: string): boolean {
  const normalized = normalizeRomaji(value);
  return normalized.length > 0 && entry.accepted.includes(normalized);
}

export function nextUnansweredIndex(
  order: readonly HiraganaEntry[],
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

export function columnsForOrder<T>(order: readonly T[], columnCount: 2 | 4 = 4): T[][] {
  const rowsPerColumn = Math.ceil(order.length / columnCount);
  const columns: T[][] = [];
  for (let column = 0; column < columnCount; column += 1) {
    columns.push(order.slice(column * rowsPerColumn, (column + 1) * rowsPerColumn));
  }
  return columns.filter((column) => column.length > 0);
}

export function scoreForAnswers(answers: Record<string, string>): number {
  return Object.keys(answers).length;
}

export function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${remainder.toString().padStart(2, "0")}`;
}

export function timeUsedSeconds(secondsLeft: number): number {
  return Math.max(0, QUIZ_SECONDS - secondsLeft);
}
