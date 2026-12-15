import { buildQuestions } from "../data/decks";
import type { DeckId, QuestionKind, QuizQuestion } from "../types";

/**
 * Deterministic multiplayer question sets.
 *
 * Every client builds the identical sequence from (deckId, seed) because
 * buildQuestions accepts an injected `random` — a seeded mulberry32 PRNG
 * derived from an FNV-1a hash of the server-issued seed. All other options
 * are fixed constants so every participant gets the same questions, options,
 * and order.
 *
 * Trust model: the Edge Function generates the canonical sequence from a
 * SECRET engine seed (never sent to clients), stores the answer key
 * server-side, and serves only sanitized question payloads. New clients
 * render `match.questions` and never rebuild locally; `buildMpQuestions` is
 * retained solely as a fallback for matches created before server-driven
 * questions shipped (those still expose their seed).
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

/* ------------------------- server-driven questions ------------------------ */

/**
 * What a client is allowed to see for a match question. The server stores the
 * full QuizQuestion privately (answer key) and serves only this sanitized
 * shape, so a modified client cannot recover correct answers from the public
 * seed + bundled deck data.
 */
export interface MpPublicQuestion {
  itemId: string;
  prompt: string;
  promptHint?: string;
  speak?: string;
  options: string[];
  itemLabel: string;
  kind?: QuestionKind;
  listen?: boolean;
  originDeckId?: DeckId;
}

export function toMpPublicQuestion(q: QuizQuestion): MpPublicQuestion {
  const out: MpPublicQuestion = {
    itemId: q.itemId,
    prompt: q.prompt,
    options: [...q.options],
    itemLabel: q.itemLabel,
  };
  if (q.promptHint !== undefined) out.promptHint = q.promptHint;
  if (q.speak !== undefined) out.speak = q.speak;
  if (q.kind !== undefined) out.kind = q.kind;
  if (q.listen !== undefined) out.listen = q.listen;
  if (q.originDeckId !== undefined) out.originDeckId = q.originDeckId;
  return out;
}

/** Parse the sanitized question array served by rooms-api. Returns null on
 *  any malformed entry so callers can fall back safely. */
export function normalizeMpQuestions(raw: unknown): MpPublicQuestion[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: MpPublicQuestion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const r = item as Record<string, unknown>;
    if (typeof r.itemId !== "string" || typeof r.prompt !== "string") return null;
    if (!Array.isArray(r.options) || r.options.some((o) => typeof o !== "string")) {
      return null;
    }
    const q: MpPublicQuestion = {
      itemId: r.itemId,
      prompt: r.prompt,
      options: r.options as string[],
      itemLabel: typeof r.itemLabel === "string" ? r.itemLabel : r.itemId,
    };
    if (typeof r.promptHint === "string") q.promptHint = r.promptHint;
    if (typeof r.speak === "string") q.speak = r.speak;
    if (typeof r.kind === "string") q.kind = r.kind as QuestionKind;
    if (r.listen === true) q.listen = true;
    if (typeof r.originDeckId === "string" && isMpDeckId(r.originDeckId)) {
      q.originDeckId = r.originDeckId;
    }
    out.push(q);
  }
  return out;
}

export interface MpQuestionSource {
  questions?: MpPublicQuestion[] | null;
  seed?: string | null;
  questionCount: number;
  settings: { deckId: string };
}

/**
 * Resolve the question list for a match. Prefers the server-supplied
 * sanitized payload; falls back to the legacy local seeded rebuild for
 * matches created before server-driven questions shipped. Returns [] when
 * neither source is available.
 */
export function resolveMatchQuestions(match: MpQuestionSource): MpPublicQuestion[] {
  if (Array.isArray(match.questions) && match.questions.length > 0) {
    return match.questions;
  }
  if (!match.seed) return [];
  const deckId = isMpDeckId(match.settings.deckId) ? match.settings.deckId : "hiragana";
  return buildMpQuestions(deckId, match.seed, match.questionCount).map(toMpPublicQuestion);
}
