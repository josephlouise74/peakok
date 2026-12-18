import { buildQuestions } from "../data/decks";
import { HIRAGANA_ENTRIES } from "../data/hiragana";
import { KATAKANA_ENTRIES } from "../data/katakana";
import { KANJI_N5 } from "../data/kanjiN5";
import { VOCAB_OPPOSITES } from "../data/vocabOpposites";
import { kanaTyperEntry, kanjiTyperEntry } from "../data/typer";
import { shuffle } from "./logic";
import type {
  DeckId,
  KanaEntry,
  KanaRow,
  QuestionKind,
  QuizQuestion,
  TypeRomajiEntry,
} from "../types";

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

/* --------------------------- game mode & content -------------------------- */

/** Multiplayer play modes. "speedrun" = multiple-choice quiz (the original
 *  mode); "typeRomaji" = the solo Type-the-Romaji contract adapted to a
 *  shared racing pool. */
export const MP_PLAY_MODES = ["speedrun", "typeRomaji"] as const;
export type MpPlayMode = (typeof MP_PLAY_MODES)[number];

export function isMpPlayMode(value: unknown): value is MpPlayMode {
  return typeof value === "string" && (MP_PLAY_MODES as readonly string[]).includes(value);
}

/** Kana character categories a room can toggle. "study-only" entries (e.g.
 *  katakana ー) are never quiz-eligible and have no toggle. "yoon" covers
 *  the small-kana combination syllables (きゃ, しゃ, …) — 36 entries per
 *  script; "extended" covers the foreign-loanword sounds (ティ, ファ, ヴァ,
 *  …) plus hiragana's rare ゔ-series. */
export const MP_KANA_TYPES = ["basic", "dakuten", "handakuten", "yoon", "extended"] as const;
export type MpKanaType = (typeof MP_KANA_TYPES)[number];

export const MP_KANA_TYPE_LABELS: Record<MpKanaType, string> = {
  basic: "Basic kana",
  dakuten: "Dakuten (゛)",
  handakuten: "Handakuten (゜)",
  yoon: "Yōon (きゃ…)",
  extended: "Extended (ティ…)",
};

export function isMpKanaType(value: unknown): value is MpKanaType {
  return typeof value === "string" && (MP_KANA_TYPES as readonly string[]).includes(value);
}

/** Gojuon rows a kana room can restrict to (Phase 5 fine-tuning). Yōon
 *  entries carry their base row, so row filters apply to them too. */
export const MP_KANA_ROWS = [
  "a",
  "ka",
  "sa",
  "ta",
  "na",
  "ha",
  "ma",
  "ya",
  "ra",
  "wa",
  "n",
] as const satisfies readonly KanaRow[];
export type MpKanaRow = (typeof MP_KANA_ROWS)[number];

export const MP_KANA_ROW_LABELS: Record<MpKanaRow, string> = {
  a: "Vowels (a)",
  ka: "K row",
  sa: "S row",
  ta: "T row",
  na: "N row",
  ha: "H row",
  ma: "M row",
  ya: "Y row",
  ra: "R row",
  wa: "W row",
  n: "N (ん)",
};

export function isMpKanaRow(value: unknown): value is KanaRow {
  return typeof value === "string" && (MP_KANA_ROWS as readonly string[]).includes(value);
}

export const MP_MODE_LABELS: Record<MpPlayMode, string> = {
  speedrun: "Speedrun Quiz",
  typeRomaji: "Type Romaji",
};

export function mpModeLabel(mode: string | null | undefined): string {
  return isMpPlayMode(mode) ? MP_MODE_LABELS[mode] : MP_MODE_LABELS.speedrun;
}

/** Short human description of a content selection for lobby/history labels:
 *  "All kana", "Basic + Dakuten", "12 kanji", etc. Returns null when the
 *  content doesn't restrict the deck's full pool. */
export function describeMpContent(deckId: string, content?: MpContentConfig | null): string | null {
  if (!isMpDeckId(deckId)) return null;
  const cfg = content ?? {};
  if (deckId === "hiragana" || deckId === "katakana") {
    const parts: string[] = [];
    if (cfg.kanaTypes?.length) {
      const all = MP_KANA_TYPES.every((t) => cfg.kanaTypes!.includes(t));
      if (!all) parts.push(cfg.kanaTypes.map((t) => MP_KANA_TYPE_LABELS[t]).join(" + "));
    }
    if (cfg.kanaRows?.length) {
      parts.push(
        `rows: ${cfg.kanaRows.map((r) => MP_KANA_ROW_LABELS[r as MpKanaRow] ?? r).join(", ")}`,
      );
    }
    return parts.length > 0 ? parts.join(" · ") : null;
  }
  if (deckId === "kanji-n5" && cfg.kanjiIds?.length) {
    const total = mpPoolSize(deckId, null);
    if (cfg.kanjiIds.length >= total) return null;
    return `${cfg.kanjiIds.length} kanji`;
  }
  return null;
}

/** Room-selected learning content. Deck-specific fields are ignored for
 *  decks they don't apply to (validated by the caller). */
export interface MpContentConfig {
  /** kana decks: which character categories are in the pool.
   *  Absent = every quiz-eligible type (legacy behaviour). */
  kanaTypes?: readonly MpKanaType[];
  /** kana decks: optional gojuon-row refinement applied on top of
   *  kanaTypes (e.g. only the ka/sa/ta rows). Absent = all rows. */
  kanaRows?: readonly KanaRow[];
  /** kanji-n5: custom selection of kanji characters (stable item ids).
   *  Absent or empty = the full N5 catalog. */
  kanjiIds?: readonly string[];
}

const MAX_KANJI_SELECTION = 200;

const KANJI_ID_SET = new Set(KANJI_N5.map((entry) => entry.character));

export function isMpKanjiId(value: unknown): value is string {
  return typeof value === "string" && KANJI_ID_SET.has(value);
}

/** Sanitize a raw content object into a valid MpContentConfig: unknown kana
 *  types dropped, kanji ids filtered to the real catalog, deduped, capped.
 *  Returns undefined fields as absent (never empty arrays) so "no content"
 *  stays distinguishable from "explicitly everything". */
export function normalizeMpContent(raw: unknown): MpContentConfig {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: MpContentConfig = {};
  if (Array.isArray(r.kanaTypes)) {
    const types = [...new Set(r.kanaTypes.filter(isMpKanaType))];
    if (types.length > 0) out.kanaTypes = types;
  }
  if (Array.isArray(r.kanaRows)) {
    const rows = [...new Set(r.kanaRows.filter(isMpKanaRow))];
    if (rows.length > 0) out.kanaRows = rows;
  }
  if (Array.isArray(r.kanjiIds)) {
    const ids = [...new Set(r.kanjiIds.filter(isMpKanjiId))].slice(0, MAX_KANJI_SELECTION);
    if (ids.length > 0) out.kanjiIds = ids;
  }
  return out;
}

/* ------------------------------ pool resolution --------------------------- */

function kanaEntriesFor(deckId: MpDeckId): readonly KanaEntry[] {
  if (deckId === "hiragana") return HIRAGANA_ENTRIES;
  if (deckId === "katakana") return KATAKANA_ENTRIES;
  return [];
}

function isKanaDeck(deckId: MpDeckId): boolean {
  return deckId === "hiragana" || deckId === "katakana";
}

/** Item ids restricting the question pool, or null for the full deck pool.
 *  Mirrors exactly what buildQuestions' poolIds filter expects: kana entry
 *  ids (`hira-*`/`kata-*`) and kanji characters. */
/** Shared kana-pool filter: quiz-eligible entries matching the selected
 *  categories (absent = all) and optional row refinement. */
function kanaPoolFiltered(deckId: MpDeckId, content?: MpContentConfig | null): KanaEntry[] {
  const cfg = content ?? {};
  const wantedTypes = cfg.kanaTypes?.length ? new Set<string>(cfg.kanaTypes) : null;
  const wantedRows = cfg.kanaRows?.length ? new Set<string>(cfg.kanaRows) : null;
  return kanaEntriesFor(deckId).filter(
    (entry) =>
      entry.quiz &&
      (!wantedTypes || wantedTypes.has(entry.type)) &&
      (!wantedRows || (entry.row !== null && wantedRows.has(entry.row))),
  );
}

export function mpPoolIds(deckId: MpDeckId, content?: MpContentConfig | null): string[] | null {
  const cfg = content ?? {};
  if (isKanaDeck(deckId) && (cfg.kanaTypes || cfg.kanaRows)) {
    // an explicit selection that matches nothing yields an EMPTY pool
    // (validation rejects it) — never silently widen to the full deck
    return kanaPoolFiltered(deckId, content).map((entry) => entry.id);
  }
  if (deckId === "kanji-n5" && cfg.kanjiIds && cfg.kanjiIds.length > 0) {
    const wanted = new Set(cfg.kanjiIds.filter(isMpKanjiId));
    if (wanted.size === 0) return null;
    return KANJI_N5.filter((entry) => wanted.has(entry.character)).map((entry) => entry.character);
  }
  return null;
}

/** Number of distinct items the configured pool can produce — used for
 *  question-count validation and the create-room preview. Never fabricates:
 *  an empty/invalid selection yields 0. */
export function mpPoolSize(deckId: MpDeckId, content?: MpContentConfig | null): number {
  const ids = mpPoolIds(deckId, content);
  if (ids) return ids.length;
  if (isKanaDeck(deckId)) return kanaEntriesFor(deckId).filter((e) => e.quiz).length;
  if (deckId === "kanji-n5") return KANJI_N5.length;
  if (deckId === "vocab-opposites") return VOCAB_OPPOSITES.length;
  return 0;
}

/** Decks that support the Type Romaji play mode. vocab-opposites is
 *  speedrun-only in multiplayer (its solo typer exists but is out of scope). */
export function mpDeckSupportsTypeRomaji(deckId: MpDeckId): boolean {
  return deckId === "hiragana" || deckId === "katakana" || deckId === "kanji-n5";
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
 * `content` restricts the pool (kana categories / custom kanji set); when
 * absent the legacy full-deck path is used so pre-feature matches still
 * rebuild identically.
 */
export function buildMpQuestions(
  deckId: MpDeckId,
  seed: string,
  questionCount?: number,
  content?: MpContentConfig | null,
): QuizQuestion[] {
  const rng = mulberry32(hashSeed(seed));
  const poolIds = mpPoolIds(deckId, content);
  const questions = buildQuestions({
    deckId,
    mode: "speedrun",
    challenge: null,
    kanaTypes: null,
    poolIds,
    questionKind: null,
    choiceCount: 4,
    masteryLevels: null,
    listenKind: null,
    random: rng,
  });
  const count = resolveMpQuestionCount(deckId, questionCount);
  return questions.slice(0, count);
}

/* ------------------------- type romaji questions ------------------------- */

/** Effective question count for any play mode: the requested count clamped
 *  to the deck max AND to the configured pool size — pools are never padded
 *  with duplicates to reach a count. */
export function resolveMpEffectiveCount(
  deckId: MpDeckId,
  content: MpContentConfig | null | undefined,
  requested?: number,
): number {
  const pool = mpPoolSize(deckId, content);
  if (pool <= 0) return 0;
  return Math.min(resolveMpQuestionCount(deckId, requested), pool);
}

function kanaTyperEntries(deckId: MpDeckId, content?: MpContentConfig | null): TypeRomajiEntry[] {
  return kanaPoolFiltered(deckId, content)
    .map(kanaTyperEntry)
    .filter((entry) => entry.accepted.length > 0);
}

function kanjiTyperEntries(content?: MpContentConfig | null): TypeRomajiEntry[] {
  const cfg = content ?? {};
  const wanted = cfg.kanjiIds?.length ? new Set(cfg.kanjiIds.filter(isMpKanjiId)) : null;
  return KANJI_N5.filter((entry) => !wanted || wanted.has(entry.character))
    .map(kanjiTyperEntry)
    .filter((entry) => entry.accepted.length > 0);
}

/** Pool size for Type Romaji specifically — entries whose accepted-answer
 *  set is empty are excluded, so this can be smaller than mpPoolSize. */
export function mpTypeRomajiPoolSize(deckId: MpDeckId, content?: MpContentConfig | null): number {
  if (deckId === "kanji-n5") return kanjiTyperEntries(content).length;
  if (isKanaDeck(deckId)) return kanaTyperEntries(deckId, content).length;
  return 0;
}

/** Map a typer-pool entry back to the deck's native learning-item id so
 *  typed questions feed the same mastery/seenCorrect/mistake grouping as
 *  every other question kind. Typer ids are pool-local (`hiragana:か`,
 *  `kanji-日`); native ids are `hira-ka` / `日`. */
function mpNativeItemId(deckId: MpDeckId, entry: TypeRomajiEntry): string {
  if (deckId === "kanji-n5") return entry.glyph;
  const match = kanaEntriesFor(deckId).find((e) => e.kana === entry.glyph);
  return match?.id ?? entry.id;
}

/** Prompt label for typed questions. Kanji accept ANY curated onyomi/kunyomi
 *  reading (Mode A — broad reading practice), so the prompt must say so
 *  rather than implying a single target reading. */
function mpTypePrompt(deckId: MpDeckId): string {
  return deckId === "kanji-n5" ? "Type one valid reading" : "Type the romaji";
}

/**
 * Build the shared Type-Romaji sequence for a match. Mirrors the solo typer
 * contract exactly: the prompt is the glyph (kanji adds its English meaning
 * as a hint), the player types romaji, and `freeTextAccepted` carries the
 * same accepted-answer set the solo game uses — kana entries accept their
 * listed `accepted` romaji variants; kanji accept every onyomi/kunyomi
 * reading expanded through romajiVariants. The accepted set is stripped
 * from client payloads and lives only in the server answer key.
 */
export function buildMpTypeQuestions(
  deckId: MpDeckId,
  seed: string,
  questionCount?: number,
  content?: MpContentConfig | null,
): QuizQuestion[] {
  const rng = mulberry32(hashSeed(seed));
  const entries =
    deckId === "kanji-n5"
      ? kanjiTyperEntries(content)
      : isKanaDeck(deckId)
        ? kanaTyperEntries(deckId, content)
        : [];
  const count = Math.min(questionCount ?? entries.length, entries.length);
  const typePrompt = mpTypePrompt(deckId);
  return shuffle(entries, rng)
    .slice(0, count)
    .map((entry) => ({
      itemId: mpNativeItemId(deckId, entry),
      prompt: entry.glyph,
      ...(entry.hint ? { promptHint: entry.hint } : {}),
      ...(entry.speak ? { speak: entry.speak } : {}),
      options: [] as string[],
      answerIndex: -1,
      answerLabel: entry.canonical,
      itemLabel: entry.glyph,
      typePrompt,
      freeTextAccepted: entry.accepted,
      freeTextCanonical: entry.canonical,
    }));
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
  /** typeRomaji matches: what the player should type ("Type the romaji").
   *  Never carries the accepted answers — those stay server-side. */
  typePrompt?: string;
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
  if (q.typePrompt !== undefined) out.typePrompt = q.typePrompt;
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
    if (typeof r.typePrompt === "string") q.typePrompt = r.typePrompt;
    out.push(q);
  }
  return out;
}

export interface MpQuestionSource {
  questions?: MpPublicQuestion[] | null;
  seed?: string | null;
  questionCount: number;
  settings: { deckId: string; mode?: string; content?: MpContentConfig | null };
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
  if (match.settings.mode === "typeRomaji" && mpDeckSupportsTypeRomaji(deckId)) {
    return buildMpTypeQuestions(
      deckId,
      match.seed,
      match.questionCount,
      match.settings.content,
    ).map(toMpPublicQuestion);
  }
  return buildMpQuestions(deckId, match.seed, match.questionCount, match.settings.content).map(
    toMpPublicQuestion,
  );
}
