"use client";

import {
  ALL_KANA_TYPES,
  KANA_POOL_GROUPS,
  kanaGroupCounts,
  kanaPoolCount,
  kanaPoolGroupsForTypes,
  kanaTypesForGroups,
} from "../data/decks";
import type { DeckId, KanaPoolType } from "../types";

interface KanaPoolSelectorProps {
  /** kana decks the selection applies to — counts are summed across them
   *  (e.g. ["hiragana","katakana"] for a mixed flashcard pool) */
  deckIds: readonly DeckId[];
  kanaTypes: readonly KanaPoolType[];
  onChange: (types: KanaPoolType[]) => void;
}

/**
 * Flexible multi-select quiz-pool picker for the kana decks. Three toggle
 * groups (Basic / Dakuten / Yōon & extended) can be combined freely; the
 * last active group can't be turned off and an "All" pill restores the
 * full pool in one tap. The live quiz count updates with every toggle.
 */
export function KanaPoolSelector({ deckIds, kanaTypes, onChange }: KanaPoolSelectorProps) {
  const counts = KANA_POOL_GROUPS.reduce(
    (acc, group) => ({ ...acc, [group.id]: 0 }),
    {} as Record<(typeof KANA_POOL_GROUPS)[number]["id"], number>,
  );
  let poolCount = 0;
  let allCount = 0;
  for (const deckId of deckIds) {
    const deckCounts = kanaGroupCounts(deckId);
    for (const group of KANA_POOL_GROUPS) counts[group.id] += deckCounts[group.id];
    poolCount += kanaPoolCount(deckId, kanaTypes);
    allCount += kanaPoolCount(deckId, ALL_KANA_TYPES);
  }

  const activeGroups = kanaPoolGroupsForTypes(kanaTypes);
  const allActive = activeGroups.size === KANA_POOL_GROUPS.length;

  function toggleGroup(id: (typeof KANA_POOL_GROUPS)[number]["id"]) {
    const next = new Set(activeGroups);
    if (next.has(id)) {
      // never allow an empty pool — the final active group stays on
      if (next.size <= 1) return;
      next.delete(id);
    } else {
      next.add(id);
    }
    onChange(kanaTypesForGroups([...next]));
  }

  return (
    <div className="kana-pool">
      <div className="segmented segmented--wrap" role="group" aria-label="Quiz pool categories">
        <button
          type="button"
          className={`segmented__btn${allActive ? " is-active" : ""}`}
          aria-pressed={allActive}
          onClick={() => onChange([...ALL_KANA_TYPES])}
        >
          All · {allCount}
        </button>
        {KANA_POOL_GROUPS.map((group) => {
          const active = activeGroups.has(group.id);
          const lastActive = active && activeGroups.size === 1;
          return (
            <button
              key={group.id}
              type="button"
              className={`segmented__btn${active ? " is-active" : ""}`}
              aria-pressed={active}
              aria-disabled={lastActive}
              title={lastActive ? "At least one pool must stay selected" : undefined}
              onClick={() => toggleGroup(group.id)}
            >
              {group.label} · {counts[group.id]}
            </button>
          );
        })}
      </div>
      <p className="kana-pool__count" role="status">
        {poolCount} {poolCount === 1 ? "entry" : "entries"} in quizzes
        {activeGroups.size === 1 ? " · the last active set can't be turned off" : ""}
      </p>
    </div>
  );
}
