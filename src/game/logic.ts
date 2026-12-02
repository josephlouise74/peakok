import { entryKey } from "../data/kana";
import type { FinishReason, GameResult, KanaEntry, TimerOption } from "../types";

export const TIMER_MS: Record<Exclude<TimerOption, "practice">, number> = {
  five: 5 * 60 * 1000,
  ten: 10 * 60 * 1000,
};

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.min(index, Math.floor(random() * (index + 1)));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function unansweredEntries(sequence: readonly KanaEntry[], answered: Record<string, boolean>): KanaEntry[] {
  return sequence.filter((entry) => !answered[entryKey(entry)]);
}

export function isComplete(sequence: readonly KanaEntry[], answered: Record<string, boolean>): boolean {
  return unansweredEntries(sequence, answered).length === 0;
}

export function nextUnansweredIndex(
  sequence: readonly KanaEntry[],
  answered: Record<string, boolean>,
  fromIndex: number,
): number | null {
  for (let offset = 1; offset <= sequence.length; offset += 1) {
    const index = (fromIndex + offset) % sequence.length;
    if (!answered[entryKey(sequence[index])]) return index;
  }
  return null;
}

export function missedEntries(sequence: readonly KanaEntry[], answered: Record<string, boolean>): KanaEntry[] {
  return unansweredEntries(sequence, answered);
}

export function formatElapsed(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function buildResult(
  sequence: readonly KanaEntry[],
  answered: Record<string, boolean>,
  correct: number,
  elapsedMs: number,
  finishReason: FinishReason,
): GameResult {
  const total = sequence.length;
  const missed = missedEntries(sequence, answered);
  return {
    correct,
    total,
    percentage: total === 0 ? 0 : Math.round((correct / total) * 100),
    elapsedMs,
    finishReason,
    missed,
  };
}
