"use client";

import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { entryKey } from "../data/kana";
import { canFinish, currentEntry } from "../game/selectors";
import { isComplete } from "../game/logic";
import type { GameState } from "../types";

interface PromptCardProps {
  state: GameState;
  onSelect: (index: number) => void;
  onFinish: () => void;
}

export function PromptCard({ state, onSelect, onFinish }: PromptCardProps) {
  const entry = currentEntry(state);
  if (!entry) return null;
  const answered = state.answered[entryKey(entry)];
  const complete = isComplete(state.sequence, state.answered);
  const reverse = state.settings?.reverse ?? false;
  const scriptBadge = state.settings?.script === "both"
    ? `${entry.romaji} · ${entry.script === "hiragana" ? "Hiragana" : "Katakana"}`
    : null;

  return (
    <section className="prompt-card" aria-label="Current prompt">
      <button
        type="button"
        className="prompt-nav"
        aria-label="Previous prompt"
        disabled={state.currentIndex === 0}
        onClick={() => onSelect(state.currentIndex - 1)}
      >
        <ChevronLeft size={22} aria-hidden="true" />
      </button>
      <div className="prompt-value-wrap">
        <div className="prompt-value" aria-live="polite" lang={reverse ? "ja" : undefined}>
          {reverse ? entry.kana : entry.romaji}
        </div>
        {scriptBadge && <div className="prompt-script">{scriptBadge}</div>}
        <div className="prompt-meta">
          {answered && <span className="answered-chip"><Check size={14} aria-hidden="true" /> Answered</span>}
          {!answered && <span>{state.currentIndex + 1} of {state.sequence.length}</span>}
        </div>
      </div>
      <button
        type="button"
        className="prompt-nav"
        aria-label="Next prompt"
        disabled={state.currentIndex === state.sequence.length - 1}
        onClick={() => onSelect(state.currentIndex + 1)}
      >
        <ChevronRight size={22} aria-hidden="true" />
      </button>
      {complete && canFinish(state) && (
        <button type="button" className="finish-button" onClick={onFinish}>Finish run</button>
      )}
    </section>
  );
}
