"use client";

import { RotateCcw, BookOpen, LayoutGrid, Volume2 } from "lucide-react";
import { Confetti } from "./Confetti";
import { speakJapanese } from "../game/speech";
import { formatMs } from "../game/logic";
import { getDeck } from "../data/decks";
import { KANJI_N5 } from "../data/kanjiN5";
import { HIRAGANA_ENTRIES } from "../data/hiragana";
import { KATAKANA_ENTRIES } from "../data/katakana";
import type { AppAction, AppState } from "../types";

interface SummaryScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
}

function headline(state: AppState): string {
  if (state.mode === "survival") {
    if (state.correctCount >= 15 && state.lives > 0) return "Survived!";
    return "Out of hearts";
  }
  return "Round complete";
}

function speakFor(itemId: string, deckId: string | null): void {
  if (deckId === "kanji-n5") {
    const kanji = KANJI_N5.find((k) => k.character === itemId);
    speakJapanese(kanji?.example.word ?? itemId);
    return;
  }
  const entries = deckId === "katakana" ? KATAKANA_ENTRIES : HIRAGANA_ENTRIES;
  const entry = entries.find((e) => e.id === itemId);
  speakJapanese(entry?.kana ?? itemId);
}

export function SummaryScreen({ state, dispatch }: SummaryScreenProps) {
  const accuracy = state.answeredCount > 0 ? Math.round((state.correctCount / state.answeredCount) * 100) : 0;
  const deck = state.deckId ? getDeck(state.deckId) : null;
  const showConfetti = state.mode === "speedrun" || (state.mode === "survival" && state.correctCount >= 15 && state.lives > 0);

  return (
    <main className="screen summary-screen">
      {showConfetti && <Confetti />}

      <h1 className="summary__title">{headline(state)}</h1>
      <p className="summary__deck">{deck ? `${deck.name} · ${state.mode === "survival" ? "Survival" : "Speedrun"}` : ""}</p>

      <div className="summary__stats">
        <div className="summary__stat">
          <span>Score</span>
          <strong>{state.score.toLocaleString()}</strong>
        </div>
        <div className="summary__stat">
          <span>Accuracy</span>
          <strong>{accuracy}%</strong>
        </div>
        <div className="summary__stat">
          <span>Best combo</span>
          <strong>×{state.bestCombo}</strong>
        </div>
        <div className="summary__stat">
          <span>Time</span>
          <strong>{formatMs(state.elapsedMs)}</strong>
        </div>
      </div>

      {state.mistakes.length > 0 && (
        <section className="missed" aria-label="Missed items">
          <h2>Missed ({state.mistakes.length})</h2>
          <ul className="missed__list">
            {state.mistakes.map((mistake) => (
              <li key={mistake.itemId}>
                <span className="missed__item font-kana">{mistake.itemLabel}</span>
                <span className="missed__answer">→ {mistake.correct}</span>
                <button
                  type="button"
                  className="icon-button icon-button--small"
                  aria-label={`Hear ${mistake.itemLabel}`}
                  onClick={() => speakFor(mistake.itemId, state.deckId)}
                >
                  <Volume2 size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="summary__actions">
        <button
          type="button"
          className="btn-primary tactile"
          onClick={() => dispatch({ type: "restartRound", now: Date.now() })}
        >
          <RotateCcw size={18} aria-hidden="true" /> Play again
        </button>
        <button
          type="button"
          className="btn-secondary tactile"
          onClick={() => dispatch({ type: "navigate", screen: "deck" })}
        >
          <LayoutGrid size={18} aria-hidden="true" /> Change deck
        </button>
        {state.mistakes.length > 0 && (
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => dispatch({ type: "openMissedStudy" })}
          >
            <BookOpen size={18} aria-hidden="true" /> Study missed
          </button>
        )}
      </div>
      <p className="summary__keys">Press Enter to play again · R to restart · Esc for lobby</p>
    </main>
  );
}
