import { KANJI_N5 } from "../data/kanjiN5";
import { shuffle } from "./logic";
import type { LearnPrefs } from "../types";

/**
 * Build the card queue for a learn session.
 * - pool = learnIds in dataset order (learnIds is already canonical)
 * - sessionSize !== "all" and pool larger → pick that many UNIQUE cards at
 *   random first, then order them (so "In order" isn't always the same
 *   first-N cards of a big deck)
 * - order "inOrder" keeps dataset order, "shuffled" randomizes
 */
export function buildLearnQueue(
  learnIds: readonly string[],
  prefs: LearnPrefs,
  random: () => number = Math.random,
): string[] {
  const wanted = new Set(learnIds);
  const ordered = KANJI_N5.filter((entry) => wanted.has(entry.character)).map(
    (entry) => entry.character,
  );

  let pool = ordered;
  if (prefs.sessionSize !== "all" && ordered.length > prefs.sessionSize) {
    const picked = new Set(shuffle(ordered, random).slice(0, prefs.sessionSize));
    pool =
      prefs.order === "inOrder"
        ? ordered.filter((character) => picked.has(character))
        : [...picked];
  }

  return prefs.order === "shuffled" ? shuffle(pool, random) : pool;
}
