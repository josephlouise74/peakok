"use client";

import { Check, X } from "lucide-react";
import type { TileState } from "../types";

interface KanaTileProps {
  tile: TileState;
  reverse: boolean;
  showHints: boolean;
  showScriptBadge: boolean;
  onSelect: (key: string) => void;
}

const SCRIPT_BADGES = {
  hiragana: "Hira",
  katakana: "Kata",
} as const;

export function KanaTile({ tile, reverse, showHints, showScriptBadge, onSelect }: KanaTileProps) {
  const { entry, status, disabled, key } = tile;
  const primary = reverse ? entry.romaji : entry.kana;
  const secondary = reverse
    ? (showScriptBadge ? SCRIPT_BADGES[entry.script] : "")
    : (showHints ? entry.romaji : "");
  const label = `Select ${reverse ? entry.romaji : entry.kana}${secondary ? `, ${secondary}` : ""}`;

  if (process.env.NODE_ENV === "development" && !reverse) {
    const pattern = entry.script === "hiragana" ? /^[\u3040-\u309F]+$/ : /^[\u30A0-\u30FF]+$/;
    if (!pattern.test(primary)) {
      console.error("Kana tile rendered non-kana primary text in normal mode", { primary, entry });
    }
  }

  return (
    <button
      type="button"
      className={`kana-tile is-${status}${entry.kana.length > 1 ? " is-combo" : ""}`}
      disabled={disabled}
      aria-label={label}
      aria-pressed={status === "correct"}
      onClick={() => onSelect(key)}
    >
      <span className="tile-primary" lang={!reverse ? "ja" : undefined}>{primary}</span>
      {secondary && <span className="tile-secondary">{secondary}</span>}
      {status === "correct" && <Check className="tile-icon" size={18} aria-hidden="true" />}
      {status === "wrong" && <X className="tile-icon" size={18} aria-hidden="true" />}
    </button>
  );
}
