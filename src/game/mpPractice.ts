import type { DeckId, QuestionKind, QuizQuestion, Screen } from "../types";
import { isMpDeckId, resolveMatchQuestions, type MpPublicQuestion } from "./mpQuestions";
import type { MpMatchInfo, MpMistakeItem, MpReviewQuestion } from "./mpApi";
import { normalizeRecallText } from "./flashcards";

/**
 * Multiplayer practice sessions — PLAY → REVIEW → IMPROVE.
 *
 * Practice questions are rebuilt from durable historical data only:
 * the sanitized question payload stored on the match plus the server answer
 * key (surfaced through match review / my_mistakes). Nothing is regenerated,
 * and practice never writes back to match records — it only feeds the
 * existing solo mastery/seenCorrect pipeline via normal AnswerRecords.
 */

const STASH_KEY = "pekok-mp-practice";
const HISTORY_OPEN_KEY = "pekok-mp-hist-open";

export interface MpPracticeStash {
  deckId: DeckId;
  /** every reviewable question from the source (for "Review all") */
  all: QuizQuestion[];
  /** where the done screen should send the player back to */
  returnScreen: Screen;
  /** set when the practice came from a historical match detail — lets the
   *  done screen reopen that exact match after returning to mpHistory */
  matchId?: string;
  matchFrom?: "matches" | "room";
}

export interface MpHistoryOpenRequest {
  matchId: string;
  from: "matches" | "room";
}

function isDeckId(v: unknown): v is DeckId {
  return isMpDeckId(v);
}

function isQuestionKind(v: unknown): v is QuestionKind {
  return v === "meaning" || v === "reading";
}

/** Typed-question payload for practice: the accepted romaji set is
 *  normalized exactly like checkRecallText expects (normalizeRecallText),
 *  deduped, and empty sets are rejected. */
export interface MpTypedPracticeSource {
  accepted: readonly string[];
  canonical: string | null;
  typePrompt?: string | null;
}

function toTypedPracticeQuestion(
  q: MpPublicQuestion,
  typed: MpTypedPracticeSource,
  deckId: DeckId,
): QuizQuestion | null {
  const accepted = [
    ...new Set(typed.accepted.map(normalizeRecallText).filter((v) => v.length > 0)),
  ];
  if (accepted.length === 0) return null;
  const canonical = typed.canonical?.trim() || accepted[0] || "";
  const out: QuizQuestion = {
    itemId: q.itemId,
    prompt: q.prompt,
    options: [],
    answerIndex: -1,
    answerLabel: canonical,
    itemLabel: q.itemLabel,
    originDeckId: q.originDeckId ?? deckId,
    typePrompt: typed.typePrompt ?? q.typePrompt ?? "Type the romaji",
    freeTextAccepted: accepted,
    freeTextCanonical: canonical,
  };
  if (q.promptHint) out.promptHint = q.promptHint;
  if (q.speak) out.speak = q.speak;
  if (q.kind) out.kind = q.kind;
  return out;
}

/** Merge a sanitized public question with its canonical answer into a
 *  QuizQuestion the solo quiz engine can run. Returns null when the answer
 *  key is missing/out of range — such questions can't be practiced.
 *  Typed questions (answerIndex null + acceptedAnswers on the review row)
 *  produce a freeTextAccepted question instead. */
export function toPracticeQuestion(
  q: MpPublicQuestion,
  answerIndex: number | null,
  answerLabel: string | null,
  deckId: DeckId,
  typed?: MpTypedPracticeSource | null,
): QuizQuestion | null {
  if (typed && typed.accepted.length > 0) {
    return toTypedPracticeQuestion(q, typed, deckId);
  }
  if (answerIndex === null || answerIndex < 0 || answerIndex >= q.options.length) {
    return null;
  }
  const out: QuizQuestion = {
    itemId: q.itemId,
    prompt: q.prompt,
    options: [...q.options],
    answerIndex,
    answerLabel: answerLabel ?? q.options[answerIndex] ?? "",
    itemLabel: q.itemLabel,
    originDeckId: q.originDeckId ?? deckId,
  };
  if (q.promptHint) out.promptHint = q.promptHint;
  if (q.speak) out.speak = q.speak;
  if (q.kind) out.kind = q.kind;
  if (q.listen) out.listen = true;
  return out;
}

export interface MpPracticeSets {
  deckId: DeckId | null;
  /** questions the caller answered incorrectly — the practice set */
  missed: QuizQuestion[];
  /** every question with a usable answer — the "review all" set */
  all: QuizQuestion[];
}

/** Split a historical match into practice sets using the caller's own
 *  review picks (isSelf flags added server-side). Questions keep their
 *  original match order. */
export function practiceSetsFromDetail(match: MpMatchInfo): MpPracticeSets {
  const deckId = isDeckId(match.settings.deckId) ? match.settings.deckId : null;
  // server-sanitized payload first; legacy seeded rebuild as fallback
  const questions = resolveMatchQuestions(match);
  const review = match.review ?? [];
  const answerByIndex = new Map(review.map((r) => [r.index, r]));
  const missedIdx = new Set<number>();
  for (const r of review) {
    if (r.picks.some((p) => p.isSelf && !p.isCorrect)) missedIdx.add(r.index);
  }

  const missed: QuizQuestion[] = [];
  const all: QuizQuestion[] = [];
  if (deckId) {
    questions.forEach((q, idx) => {
      const rv = answerByIndex.get(idx);
      const typed = typedSourceFromReview(rv, q);
      const pq = toPracticeQuestion(
        q,
        rv?.answerIndex ?? null,
        rv?.answerLabel ?? null,
        deckId,
        typed,
      );
      if (!pq) return;
      all.push(pq);
      if (missedIdx.has(idx)) missed.push(pq);
    });
  }
  return { deckId, missed, all };
}

/** Review row → typed-practice payload. Only typeRomaji questions carry
 *  acceptedAnswers; anything else returns null so MC practice is unchanged. */
function typedSourceFromReview(
  rv: MpReviewQuestion | undefined,
  q: MpPublicQuestion,
): MpTypedPracticeSource | null {
  if (!rv?.acceptedAnswers || rv.acceptedAnswers.length === 0) return null;
  return {
    accepted: rv.acceptedAnswers,
    canonical: rv.answerLabel,
    typePrompt: rv.typePrompt ?? q.typePrompt ?? null,
  };
}

/** Convert an aggregate mistake item into a practice question. deckId comes
 *  from the match that produced the mistake (already a valid MpDeckId).
 *  Typed mistakes (typeAccepted present) become freeTextAccepted questions. */
export function mistakeToQuestion(m: MpMistakeItem): QuizQuestion | null {
  const deckId = isDeckId(m.deckId) ? m.deckId : null;
  if (!deckId) return null;
  const q: MpPublicQuestion = {
    itemId: m.itemId,
    prompt: m.prompt,
    options: m.options,
    itemLabel: m.itemLabel,
    ...(m.promptHint ? { promptHint: m.promptHint } : {}),
    ...(m.speak ? { speak: m.speak } : {}),
    ...(isQuestionKind(m.kind) ? { kind: m.kind } : {}),
    ...(m.typePrompt ? { typePrompt: m.typePrompt } : {}),
    originDeckId: deckId,
  };
  const typed =
    m.typeAccepted && m.typeAccepted.length > 0
      ? {
          accepted: m.typeAccepted,
          canonical: m.typeCanonical ?? m.answerLabel,
          typePrompt: m.typePrompt ?? null,
        }
      : null;
  return toPracticeQuestion(q, m.answerIndex, m.answerLabel, deckId, typed);
}

/* ------------------------------ session stash ----------------------------- */
// sessionStorage (not localStorage): the stash only needs to survive the
// practice → done → back navigation within one tab session.

export function stashMpPractice(stash: MpPracticeStash): void {
  try {
    window.sessionStorage.setItem(STASH_KEY, JSON.stringify(stash));
  } catch {
    // storage unavailable — practice still works, "review all" just won't
  }
}

export function readMpPracticeStash(): MpPracticeStash | null {
  try {
    const raw = window.sessionStorage.getItem(STASH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MpPracticeStash>;
    if (!isDeckId(parsed.deckId) || !Array.isArray(parsed.all)) return null;
    const all = parsed.all.filter(
      (q): q is QuizQuestion =>
        !!q &&
        typeof q === "object" &&
        typeof q.itemId === "string" &&
        typeof q.prompt === "string" &&
        Array.isArray(q.options) &&
        typeof q.answerIndex === "number",
    );
    if (all.length === 0) return null;
    return {
      deckId: parsed.deckId,
      all,
      returnScreen:
        typeof parsed.returnScreen === "string" ? (parsed.returnScreen as Screen) : "mpMistakes",
      ...(typeof parsed.matchId === "string" ? { matchId: parsed.matchId } : {}),
      ...(parsed.matchFrom === "room" || parsed.matchFrom === "matches"
        ? { matchFrom: parsed.matchFrom }
        : {}),
    };
  } catch {
    return null;
  }
}

export function clearMpPracticeStash(): void {
  try {
    window.sessionStorage.removeItem(STASH_KEY);
  } catch {
    // best-effort
  }
}

/** Ask MpHistoryScreen to reopen a specific match detail on next mount —
 *  same handoff pattern as the recent-rooms → room archive flow. */
export function queueMpHistoryOpen(req: MpHistoryOpenRequest): void {
  try {
    window.sessionStorage.setItem(HISTORY_OPEN_KEY, JSON.stringify(req));
  } catch {
    // best-effort
  }
}

export function consumeMpHistoryOpen(): MpHistoryOpenRequest | null {
  try {
    const raw = window.sessionStorage.getItem(HISTORY_OPEN_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(HISTORY_OPEN_KEY);
    const parsed = JSON.parse(raw) as Partial<MpHistoryOpenRequest>;
    if (typeof parsed.matchId !== "string" || !parsed.matchId) return null;
    return {
      matchId: parsed.matchId,
      from: parsed.from === "room" ? "room" : "matches",
    };
  } catch {
    return null;
  }
}

/* --------------------------- saved review items --------------------------- */
// Smallest safe persistence model: owner-scoped localStorage keyed by the
// multiplayer identity id (works for anonymous guests AND signed-in users,
// no schema change, survives rematches because items store question
// snapshots, not match references). Not synced cross-device — documented
// limitation; a future migration could promote this to a table if needed.

export interface MpSavedItem {
  key: string;
  question: QuizQuestion;
  itemLabel: string;
  prompt: string;
  deckId: DeckId;
  savedAt: number;
  roomName?: string;
}

function savedKey(userId: string): string {
  return `pekok-mp-saved:${userId}`;
}

function isSavedItem(v: unknown): v is MpSavedItem {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  const q = r.question as Record<string, unknown> | undefined;
  return (
    typeof r.key === "string" &&
    !!q &&
    typeof q === "object" &&
    typeof q.itemId === "string" &&
    typeof q.prompt === "string" &&
    Array.isArray(q.options) &&
    typeof q.answerIndex === "number" &&
    isDeckId(r.deckId)
  );
}

export function loadMpSaved(userId: string): MpSavedItem[] {
  try {
    const raw = window.localStorage.getItem(savedKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter(isSavedItem) : [];
  } catch {
    return [];
  }
}

function writeMpSaved(userId: string, items: MpSavedItem[]): void {
  try {
    window.localStorage.setItem(savedKey(userId), JSON.stringify(items));
  } catch {
    // storage full/unavailable — collection just won't persist
  }
}

export function addMpSaved(
  userId: string,
  item: Omit<MpSavedItem, "savedAt"> & { savedAt?: number },
): MpSavedItem[] {
  const items = loadMpSaved(userId).filter((i) => i.key !== item.key);
  items.unshift({ ...item, savedAt: item.savedAt ?? Date.now() });
  writeMpSaved(userId, items);
  return items;
}

export function removeMpSaved(userId: string, key: string): MpSavedItem[] {
  const items = loadMpSaved(userId).filter((i) => i.key !== key);
  writeMpSaved(userId, items);
  return items;
}
