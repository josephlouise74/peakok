import { buildQuestions } from "../data/decks";
import type { QuizQuestion } from "../types";

/**
 * Deterministic multiplayer question sets.
 *
 * Every client builds the identical sequence from (deckId, seed) because
 * buildQuestions accepts an injected `random` — a seeded mulberry32 PRNG
 * derived from an FNV-1a hash of the server-issued seed. All other options
 * are fixed constants so every participant gets the same questions, options,
 * and order. The Edge Function stores the seed; it does NOT rebuild questions
 * (answer correctness is client-reported — see docs for the trust model).
 */

export const MP_DECK_IDS = ["hiragana", "katakana", "kanji-n5", "vocab-opposites"] as const;
export type MpDeckId = (typeof MP_DECK_IDS)[number];

export const MP_SPEEDRUN_COUNT: Record<MpDeckId, number> = {
  hiragana: 20,
  katakana: 20,
  "kanji-n5": 10,
  "vocab-opposites": 20,
};

/** Allowed question-count choices per deck (clamped to the deck's max). */
export function resolveMpQuestionCount(deckId: MpDeckId, requested?: number): number {
  const max = MP_SPEEDRUN_COUNT[deckId];
  if (requested === 10 || requested === 20) return Math.min(requested, max);
  return max;
}

export function isMpDeckId(value: unknown): value is MpDeckId {
  return typeof value === "string" && (MP_DECK_IDS as readonly string[]).includes(value);
}

/** FNV-1a 32-bit hash → PRNG seed. Deterministic across clients/runtimes. */
export function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** mulberry32 — small fast deterministic PRNG. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Build the shared speedrun question sequence for a match.
 * `questionCount` is clamped to the deck maximum; the prefix is deterministic.
 */
export function buildMpQuestions(
  deckId: MpDeckId,
  seed: string,
  questionCount?: number,
): QuizQuestion[] {
  const rng = mulberry32(hashSeed(seed));
  const questions = buildQuestions({
    deckId,
    mode: "speedrun",
    challenge: null,
    includeDakuten: true,
    poolIds: null,
    questionKind: null,
    choiceCount: 4,
    masteryLevels: null,
    listenKind: null,
    random: rng,
  });
  const count = resolveMpQuestionCount(deckId, questionCount);
  return questions.slice(0, count);
}
