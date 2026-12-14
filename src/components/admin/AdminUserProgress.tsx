"use client";

import { useMemo } from "react";
import type { DeckId, KanaItemMastery, KanjiItemMastery, SaveData } from "../../types";
import type { AdminProgressRow } from "../../game/adminApi";
import { sanitizeSaveData } from "../../game/save";
import { kanjiCombinedLevel, MASTERED_LEVEL } from "../../game/mastery";
import { getDeck, getDeckEntries } from "../../data/decks";
import { formatDateTimeFull } from "../adminFormat";

interface AdminUserProgressProps {
  progress: AdminProgressRow | null;
}

interface DeckProgress {
  deckId: DeckId;
  name: string;
  total: number;
  seenCorrect: number;
  masteryPct: number;
  mastered: number;
  learning: number;
  lastSeen: number | null;
}

const DECK_IDS: DeckId[] = ["hiragana", "katakana", "kanji-n5", "vocab-opposites"];

function kanaCounts(
  mastery: Record<string, KanaItemMastery>,
  ids: ReadonlySet<string>,
): { mastered: number; learning: number; lastSeen: number | null } {
  let mastered = 0;
  let learning = 0;
  let lastSeen: number | null = null;
  for (const id of ids) {
    const rec = mastery[id];
    if (!rec) continue;
    if (rec.lastSeen && (lastSeen === null || rec.lastSeen > lastSeen)) lastSeen = rec.lastSeen;
    if (rec.level >= MASTERED_LEVEL) mastered += 1;
    else if (rec.level > 0) learning += 1;
  }
  return { mastered, learning, lastSeen };
}

function kanjiCounts(
  mastery: Record<string, KanjiItemMastery>,
  ids: ReadonlySet<string>,
): { mastered: number; learning: number; lastSeen: number | null } {
  let mastered = 0;
  let learning = 0;
  let lastSeen: number | null = null;
  for (const id of ids) {
    const rec = mastery[id];
    if (!rec) continue;
    const last = Math.max(rec.meaning.lastSeen, rec.reading.lastSeen);
    if (last && (lastSeen === null || last > lastSeen)) lastSeen = last;
    const level = kanjiCombinedLevel(rec);
    if (level >= MASTERED_LEVEL) mastered += 1;
    else if (level > 0) learning += 1;
  }
  return { mastered, learning, lastSeen };
}

function computeDeckProgress(save: SaveData): DeckProgress[] {
  return DECK_IDS.map((deckId) => {
    const entries = getDeckEntries(deckId, true);
    const deck = getDeck(deckId);
    const ids = new Set<string>();
    for (const entry of entries) {
      if ("character" in entry) ids.add((entry as { character: string }).character);
      else if ("id" in entry) ids.add((entry as { id: string }).id);
    }
    const counts =
      deckId === "kanji-n5"
        ? kanjiCounts(save.kanjiMastery, ids)
        : kanaCounts(deckId === "vocab-opposites" ? save.vocabMastery : save.kanaMastery, ids);
    return {
      deckId,
      name: deck.name,
      total: entries.length,
      seenCorrect: save.seenCorrect[deckId]?.length ?? 0,
      masteryPct: save.mastery[deckId] ?? 0,
      mastered: counts.mastered,
      learning: counts.learning,
      lastSeen: counts.lastSeen,
    };
  });
}

export function AdminUserProgress({ progress }: AdminUserProgressProps) {
  const save = useMemo(() => (progress ? sanitizeSaveData(progress.data) : null), [progress]);

  if (!progress || !save) {
    return (
      <section className="admin-card" aria-label="Learning progress">
        <h2 className="progress-section__title">Learning progress</h2>
        <p className="admin-muted">
          No cloud progress record for this user. Progress may exist only on their device until the
          next sync.
        </p>
      </section>
    );
  }

  const decks = computeDeckProgress(save);

  return (
    <section className="admin-card" aria-label="Learning progress">
      <h2 className="progress-section__title">Learning progress</h2>
      <p className="admin-muted">
        Cloud progress snapshot · revision {progress.revision} · updated{" "}
        {formatDateTimeFull(progress.updated_at)}
      </p>
      <ul className="admin-progress-list">
        {decks.map((d) => (
          <li key={d.deckId} className="admin-progress-row">
            <div className="admin-progress-row__head">
              <span className="admin-progress-row__name">{d.name}</span>
              <span className="admin-progress-row__pct">{Math.round(d.masteryPct)}%</span>
            </div>
            <div
              className="admin-progress-bar"
              role="progressbar"
              aria-valuenow={Math.round(d.masteryPct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${d.name} mastery`}
            >
              <div
                className="admin-progress-bar__fill"
                style={{ width: `${Math.min(100, Math.max(0, d.masteryPct))}%` }}
              />
            </div>
            <div className="admin-progress-row__meta">
              {d.mastered} mastered · {d.learning} learning · {d.seenCorrect} seen correct ·{" "}
              {d.total} items
              {d.lastSeen !== null ? ` · last practiced ${formatDateTimeFull(d.lastSeen)}` : ""}
            </div>
          </li>
        ))}
      </ul>
      <p className="admin-muted">
        Mastery levels are per-item (0–4); “mastered” means level ≥ {MASTERED_LEVEL}. Flashcard
        self-grades are tracked separately from objective quiz accuracy.
      </p>
    </section>
  );
}
