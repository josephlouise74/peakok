import type { RoundMode } from "../types";

/** Speedrun: 100 base points + up to 50 speed bonus, decaying to 0 at 8s. */
export function speedrunPoints(responseMs: number): number {
  const bonus = Math.max(0, Math.round(50 * (1 - responseMs / 8000)));
  return 100 + bonus;
}

/** Survival: 100 base scaled by combo multiplier (x1.0 at combo 0, +0.1 per
 *  combo step, capped at x3.0). */
export function survivalPoints(combo: number): number {
  const multiplier = Math.min(3, 1 + 0.1 * Math.max(0, combo));
  return Math.round(100 * multiplier);
}

export function pointsFor(mode: RoundMode, combo: number, responseMs: number): number {
  return mode === "speedrun" ? speedrunPoints(responseMs) : survivalPoints(combo);
}
