import type { ReviewRecord } from "../types";

/** Leitner-style review ladder (days between successful reviews). This is a
 *  simple fixed-interval scheduler — NOT FSRS or SM-2. A wrong grade drops
 *  the card back to stage 0 and counts a lapse. */
export const SRS_INTERVALS_DAYS = [1, 3, 7, 14, 30] as const;
export const SRS_DAY_MS = 24 * 60 * 60 * 1000;

export function emptyReviewRecord(now: number): ReviewRecord {
  return {
    stage: 0,
    intervalDays: SRS_INTERVALS_DAYS[0],
    dueAt: now,
    lastReviewedAt: now,
    reviews: 0,
    lapses: 0,
  };
}

/** Record one flashcard grade. Correct → advance one stage (capped at the
 *  longest interval); a first-ever pass lands on the 1-day step, repeats
 *  climb 3 → 7 → 14 → 30 days. Wrong → back to stage 0 (1-day retry) and
 *  counts a lapse. */
export function recordReview(
  prev: ReviewRecord | undefined,
  correct: boolean,
  now: number,
): ReviewRecord {
  const base = prev ?? emptyReviewRecord(now);
  const stage = correct ? (prev ? Math.min(base.stage + 1, SRS_INTERVALS_DAYS.length - 1) : 0) : 0;
  const intervalDays = SRS_INTERVALS_DAYS[stage];
  return {
    stage,
    intervalDays,
    dueAt: now + intervalDays * SRS_DAY_MS,
    lastReviewedAt: now,
    reviews: base.reviews + 1,
    lapses: base.lapses + (correct ? 0 : 1),
  };
}

/** Storage key for a flashcard item: `${deckId}:${itemId}` so identical
 *  itemIds across decks never collide. When `objective` is given the key
 *  gains a third segment (`${deckId}:${itemId}:${objective}`) so distinct
 *  recall skills — e.g. kanji meaning vs reading, kana recognition vs
 *  production — keep independent schedules. Deck ids, item ids, and
 *  objectives never contain ":". */
export function reviewKey(deckId: string, itemId: string, objective?: string): string {
  return objective ? `${deckId}:${itemId}:${objective}` : `${deckId}:${itemId}`;
}

/** Item-level identity for a schedule key: strips the objective segment.
 *  `kanji-n5:水:meaning` → `kanji-n5:水`; legacy two-segment keys pass
 *  through unchanged. */
export function reviewItemKey(key: string): string {
  const first = key.indexOf(":");
  if (first < 0) return key;
  const second = key.indexOf(":", first + 1);
  return second < 0 ? key : key.slice(0, second);
}

/** Write one grade into a schedule, returning a NEW record map.
 *  Backward-compatible migration: saves written before per-objective keys
 *  stored one record at `${deckId}:${itemId}`. The first objective-scoped
 *  grade adopts that record as its starting point and removes the legacy
 *  key — history is preserved inside the objective record, never discarded.
 *  Objective-less writes (non-flashcard callers) keep the legacy key. */
export function withReviewRecord(
  schedule: Readonly<Record<string, ReviewRecord>>,
  deckId: string,
  itemId: string,
  objective: string | undefined,
  correct: boolean,
  now: number,
): Record<string, ReviewRecord> {
  const key = reviewKey(deckId, itemId, objective);
  const out = { ...schedule };
  let prev = out[key];
  if (objective !== undefined) {
    const legacyKey = reviewKey(deckId, itemId);
    if (legacyKey !== key && out[legacyKey] !== undefined) {
      if (prev === undefined) prev = out[legacyKey];
      delete out[legacyKey];
    }
  }
  out[key] = recordReview(prev, correct, now);
  return out;
}

export function isReviewDue(record: ReviewRecord | undefined, now: number): boolean {
  return record !== undefined && record.dueAt <= now;
}

/** Convenience wrapper for UI code — keeps Date.now() out of components. */
export function isReviewDueNow(record: ReviewRecord | undefined): boolean {
  return isReviewDue(record, Date.now());
}

/** Is ONE specific objective due? An exact objective record wins. When the
 *  objective has no record: if sibling objective records exist for the item
 *  it was never reviewed → not due; otherwise fall back to the legacy
 *  `${deckId}:${itemId}` record (pre-objective saves). */
export function isObjectiveReviewDue(
  schedule: Readonly<Record<string, ReviewRecord>>,
  deckId: string,
  itemId: string,
  objective: string,
  now: number,
): boolean {
  const exact = schedule[reviewKey(deckId, itemId, objective)];
  if (exact !== undefined) return isReviewDue(exact, now);
  const itemKey = `${deckId}:${itemId}`;
  const prefix = `${itemKey}:`;
  let legacy: ReviewRecord | undefined;
  for (const [key, record] of Object.entries(schedule)) {
    if (key === itemKey) legacy = record;
    else if (key.startsWith(prefix)) return false; // sibling objectives exist
  }
  return isReviewDue(legacy, now);
}

/** Item-level due check: an item is due when its legacy/item-level record
 *  OR any per-objective record (`${deckId}:${itemId}:*`) is due. Pool
 *  filters operate on items, so any overdue objective makes the item due. */
export function isItemReviewDue(
  schedule: Readonly<Record<string, ReviewRecord>>,
  deckId: string,
  itemId: string,
  now: number,
): boolean {
  const itemKey = `${deckId}:${itemId}`;
  if (isReviewDue(schedule[itemKey], now)) return true;
  const prefix = `${itemKey}:`;
  for (const [key, record] of Object.entries(schedule)) {
    if (key.startsWith(prefix) && isReviewDue(record, now)) return true;
  }
  return false;
}

export function isItemReviewDueNow(
  schedule: Readonly<Record<string, ReviewRecord>>,
  deckId: string,
  itemId: string,
): boolean {
  return isItemReviewDue(schedule, deckId, itemId, Date.now());
}

/** Set of item-level keys (`${deckId}:${itemId}`) with at least one due
 *  record — computed once per pool resolution instead of per item. */
export function collectDueReviewItems(
  schedule: Readonly<Record<string, ReviewRecord>>,
  now: number,
): Set<string> {
  const out = new Set<string>();
  for (const [key, record] of Object.entries(schedule)) {
    if (isReviewDue(record, now)) out.add(reviewItemKey(key));
  }
  return out;
}

export interface SrsStats {
  /** review records due now or in the past (per objective) */
  due: number;
  /** scheduled records not yet due */
  scheduled: number;
  /** distinct items never reviewed through the flashcard SRS */
  newCount: number;
}

export function srsStats(
  schedule: Readonly<Record<string, ReviewRecord>>,
  totalItems: number,
  now: number,
): SrsStats {
  let due = 0;
  let scheduled = 0;
  const items = new Set<string>();
  for (const [key, record] of Object.entries(schedule)) {
    items.add(reviewItemKey(key));
    if (record.dueAt <= now) due += 1;
    else scheduled += 1;
  }
  return { due, scheduled, newCount: Math.max(0, totalItems - items.size) };
}
