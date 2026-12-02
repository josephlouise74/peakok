"use client";

import { useMemo } from "react";
import { entryKey, rowLabel } from "../data/kana";
import { tileStates } from "../game/selectors";
import type { GameState, TileState } from "../types";
import { KanaTile } from "./KanaTile";

interface KanaGridProps {
  state: GameState;
  onAnswer: (key: string) => void;
  onWrong: (key: string) => void;
}

interface SectionGroup {
  key: string;
  label: string;
  tiles: TileState[];
}

export function KanaGrid({ state, onAnswer, onWrong }: KanaGridProps) {
  const groups = useMemo<SectionGroup[]>(() => {
    const tiles = tileStates(state);
    const result: SectionGroup[] = [];
    for (const tile of tiles) {
      const key = `${tile.entry.script}:${tile.entry.set}:${tile.entry.row}`;
      const last = result[result.length - 1];
      if (last?.key === key) last.tiles.push(tile);
      else result.push({ key, label: rowLabel(tile.entry), tiles: [tile] });
    }
    return result;
  }, [state]);

  const settings = state.settings;
  const reverse = settings?.reverse ?? false;
  const showHints = settings?.showHints ?? false;
  const showScriptBadge = settings?.script === "both";
  const promptKey = state.sequence[state.currentIndex] ? entryKey(state.sequence[state.currentIndex]) : null;

  return (
    <div className="kana-grid" role="group" aria-label="Answer tiles">
      {groups.map((group) => (
        <section className="kana-section" key={group.key} aria-label={group.label}>
          <h2>{group.label}</h2>
          <div className="kana-section-grid">
            {group.tiles.map((tile) => (
              <KanaTile
                key={tile.key}
                tile={tile}
                reverse={reverse}
                showHints={showHints}
                showScriptBadge={showScriptBadge}
                onSelect={(key) => {
                  if (key === promptKey) onAnswer(key);
                  else onWrong(key);
                }}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
