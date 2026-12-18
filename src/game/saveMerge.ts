import type { KanaItemMastery, KanjiItemMastery, SaveData } from "../types";

/**
 * Deterministic SaveData merge for cloud sync + guest→account migration
 * (Decision F approximation, documented in
 * docs/PEAKOK_AUTH_AND_SYNC_ARCHITECTURE.md §5):
 *  - seenCorrect / customSets / customSelection: union (append-only)
 *  - per-item mastery: max level, summed counters, latest lastSeen
 *  - bests: per-key higher score (tie → lower timeMs)
 *  - stats: element-wise max (played-sum would double-count shared play)
 *  - scalar prefs: `preferred` side wins
 */

function mergeKanaMap(
  a: Record<string, KanaItemMastery>,
  b: Record<string, KanaItemMastery>,
): Record<string, KanaItemMastery> {
  const out: Record<string, KanaItemMastery> = { ...a };
  for (const [id, recB] of Object.entries(b)) {
    const recA = out[id];
    if (!recA) {
      out[id] = recB;
      continue;
    }
    out[id] = {
      level: Math.max(recA.level, recB.level),
      correct: recA.correct + recB.correct,
      wrong: recA.wrong + recB.wrong,
      lastSeen: Math.max(recA.lastSeen, recB.lastSeen),
    };
  }
  return out;
}

function mergeKanjiMap(
  a: Record<string, KanjiItemMastery>,
  b: Record<string, KanjiItemMastery>,
): Record<string, KanjiItemMastery> {
  const out: Record<string, KanjiItemMastery> = { ...a };
  for (const [id, recB] of Object.entries(b)) {
    const recA = out[id];
    if (!recA) {
      out[id] = recB;
      continue;
    }
    const merged: KanjiItemMastery = { ...recA };
    for (const kind of Object.keys(recB) as (keyof KanjiItemMastery)[]) {
      const kindA = recA[kind];
      const kindB = recB[kind];
      if (!kindA) {
        merged[kind] = kindB;
      } else {
        merged[kind] = {
          level: Math.max(kindA.level, kindB.level),
          correct: kindA.correct + kindB.correct,
          wrong: kindA.wrong + kindB.wrong,
          lastSeen: Math.max(kindA.lastSeen, kindB.lastSeen),
        };
      }
    }
    out[id] = merged;
  }
  return out;
}

export function mergeSaveData(a: SaveData, b: SaveData, prefer: "a" | "b"): SaveData {
  const pref = prefer === "a" ? a : b;
  const other = prefer === "a" ? b : a;

  const seenCorrect = { ...pref.seenCorrect };
  for (const deckId of Object.keys(seenCorrect) as (keyof SaveData["seenCorrect"])[]) {
    seenCorrect[deckId] = [
      ...new Set([...(seenCorrect[deckId] ?? []), ...(other.seenCorrect[deckId] ?? [])]),
    ];
  }

  const customSetIds = new Set([
    ...pref.customSets.map((s) => s.id),
    ...other.customSets.map((s) => s.id),
  ]);
  const customSets = [...customSetIds]
    .map(
      (id) => pref.customSets.find((s) => s.id === id) ?? other.customSets.find((s) => s.id === id),
    )
    .filter((s): s is SaveData["customSets"][number] => Boolean(s));

  const bests = { ...pref.bests };
  for (const [key, value] of Object.entries(other.bests)) {
    const existing = bests[key];
    if (
      !existing ||
      value.score > existing.score ||
      (value.score === existing.score && value.timeMs < existing.timeMs)
    ) {
      bests[key] = value;
    }
  }

  const stats = { ...pref.stats };
  for (const [key, value] of Object.entries(other.stats)) {
    const existing = stats[key];
    stats[key] = existing
      ? {
          played: Math.max(existing.played, value.played),
          correct: Math.max(existing.correct, value.correct),
          bestCombo: Math.max(existing.bestCombo, value.bestCombo),
        }
      : value;
  }

  const mastery = { ...pref.mastery };
  for (const deckId of Object.keys(mastery) as (keyof SaveData["mastery"])[]) {
    mastery[deckId] = Math.max(mastery[deckId] ?? 0, other.mastery[deckId] ?? 0);
  }

  return {
    prefs: pref.prefs,
    mastery,
    bests,
    stats,
    seenCorrect,
    kanjiMastery: mergeKanjiMap(pref.kanjiMastery, other.kanjiMastery),
    survivalPrefs: pref.survivalPrefs,
    packSize: pref.packSize,
    customSets,
    customSelection: [...new Set([...pref.customSelection, ...other.customSelection])],
    learnPrefs: pref.learnPrefs,
    kanaMastery: mergeKanaMap(pref.kanaMastery, other.kanaMastery),
    vocabMastery: mergeKanaMap(pref.vocabMastery, other.vocabMastery),
    kanaTypes: pref.kanaTypes,
    reviewSchedule: mergeReviewSchedule(pref.reviewSchedule, other.reviewSchedule),
  };
}

/** Per-key merge: the record with the later lastReviewedAt wins, so the
 *  most recent grading on either side survives a merge. */
function mergeReviewSchedule(
  a: SaveData["reviewSchedule"],
  b: SaveData["reviewSchedule"],
): SaveData["reviewSchedule"] {
  const out = { ...a };
  for (const [key, recB] of Object.entries(b)) {
    const recA = out[key];
    if (!recA || recB.lastReviewedAt > recA.lastReviewedAt) out[key] = recB;
  }
  return out;
}
