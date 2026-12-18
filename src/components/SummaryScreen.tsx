"use client";

import { RotateCcw, BookOpen, LayoutGrid, ListChecks, Volume2 } from "lucide-react";
import { Confetti } from "./Confetti";
import { speakJapanese } from "../game/speech";
import { formatMs } from "../game/logic";
import { getDeck } from "../data/decks";
import { isKanjiMastered, kanjiMasteryProgress } from "../game/mastery";
import { KANJI_N5 } from "../data/kanjiN5";
import { HIRAGANA_ENTRIES } from "../data/hiragana";
import { KATAKANA_ENTRIES } from "../data/katakana";
import { VOCAB_OPPOSITES } from "../data/vocabOpposites";
import type { AppAction, AppState, SaveData } from "../types";

interface SummaryScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  save: SaveData;
}

function headline(state: AppState): string {
  if (state.mode === "survival") {
    if (state.correctCount >= 15 && state.lives > 0) return "Survived!";
    return "Out of hearts";
  }
  return "Round complete";
}

function speakFor(itemId: string, deckId: string | null): void {
  // mixed flashcard sessions have deckId null — infer the deck from the item
  // id prefix (hira-/kata-), the vocab dataset, or fall back to kanji
  const resolved =
    deckId ??
    (itemId.startsWith("kata-")
      ? "katakana"
      : itemId.startsWith("hira-")
        ? "hiragana"
        : VOCAB_OPPOSITES.some((entry) => entry.id === itemId)
          ? "vocab-opposites"
          : "kanji-n5");
  if (resolved === "vocab-opposites") {
    const entry = VOCAB_OPPOSITES.find((e) => e.id === itemId);
    speakJapanese(entry?.word ?? itemId);
    return;
  }
  if (resolved === "kanji-n5") {
    const kanji = KANJI_N5.find((k) => k.character === itemId);
    speakJapanese(kanji?.example.word ?? itemId);
    return;
  }
  const entries = resolved === "katakana" ? KATAKANA_ENTRIES : HIRAGANA_ENTRIES;
  const entry = entries.find((e) => e.id === itemId);
  speakJapanese(entry?.kana ?? itemId);
}

export function SummaryScreen({ state, dispatch, save }: SummaryScreenProps) {
  const accuracy = state.answeredCount > 0 ? Math.round((state.correctCount / state.answeredCount) * 100) : 0;
  const deck = state.deckId ? getDeck(state.deckId) : null;
  const isFlashcards = state.mode === "flashcards";
  const flashcardDeckLabel =
    state.flashcardConfig?.deckId === "mixed" ? "Mixed decks" : deck?.name ?? "Flashcards";
  const showConfetti =
    state.mode === "speedrun" ||
    (state.mode === "survival" && state.correctCount >= 15 && state.lives > 0) ||
    (isFlashcards && accuracy >= 80);

  // kanji pack progress: mastered count within the round's pool, delta vs
  // the snapshot taken when the round started
  const poolIds = state.deckId === "kanji-n5" ? state.roundConfig?.poolIds ?? null : null;
  const masteredNow = poolIds
    ? poolIds.filter((id) => isKanjiMastered(save.kanjiMastery[id])).length
    : 0;
  const newlyMastered = poolIds ? Math.max(0, masteredNow - state.packStartMastered) : 0;
  const poolProgress =
    poolIds && poolIds.length > 0
      ? Math.round(
          (poolIds.reduce((sum, id) => sum + kanjiMasteryProgress(save.kanjiMastery[id]), 0) /
            poolIds.length) *
            100,
        )
      : 0;

  return (
    <main className="screen summary-screen">
      {showConfetti && <Confetti />}

      <h1 className="summary__title">{headline(state)}</h1>
      <p className="summary__deck">
        {isFlashcards
          ? `${flashcardDeckLabel} · Flashcards`
          : deck
            ? `${deck.name} · ${state.mode === "survival" ? "Survival" : "Speedrun"}`
            : ""}
      </p>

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

      {poolIds && (
        <section className="summary__pool" aria-label="Pack progress">
          <div className="summary__pool-head">
            <span>Pack mastery</span>
            <strong>
              {masteredNow}/{poolIds.length} mastered · {poolProgress}%
            </strong>
          </div>
          <span className="mastery__bar" role="progressbar" aria-valuenow={poolProgress} aria-valuemin={0} aria-valuemax={100}>
            <span className="mastery__fill" style={{ width: `${poolProgress}%` }} />
          </span>
          {newlyMastered > 0 && (
            <p className="summary__newly">★ {newlyMastered} kanji newly mastered</p>
          )}
        </section>
      )}

      {state.mistakes.length > 0 && (
        <section className="missed" aria-label="Missed items">
          <h2>Missed ({state.mistakes.length})</h2>
          <ul className="missed__list">
            {state.mistakes.map((mistake, index) => (
              <li key={`${mistake.itemId}-${index}`}>
                <span className="missed__item font-kana">{mistake.itemLabel}</span>
                <span className="missed__answer">→ {mistake.correct}</span>
                <button
                  type="button"
                  className="icon-button icon-button--small"
                  aria-label={`Hear ${mistake.itemLabel}`}
                  onClick={() => speakFor(mistake.itemId, mistake.originDeckId ?? state.deckId)}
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
        {isFlashcards && state.mistakes.length > 0 && (
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => dispatch({ type: "reviewMissedFlashcards", now: Date.now() })}
          >
            <RotateCcw size={18} aria-hidden="true" /> Review missed cards
          </button>
        )}
        {state.deckId ? (
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => dispatch({ type: "navigate", screen: "deck" })}
          >
            <LayoutGrid size={18} aria-hidden="true" /> Change deck
          </button>
        ) : (
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => dispatch({ type: "openFlashcardSetup", from: "lobby" })}
          >
            <LayoutGrid size={18} aria-hidden="true" /> Adjust setup
          </button>
        )}
        {state.mistakes.length > 0 && state.deckId && (
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => dispatch({ type: "openMissedStudy" })}
          >
            <BookOpen size={18} aria-hidden="true" /> Study missed
          </button>
        )}
        {state.deckId === "kanji-n5" && state.mistakes.length > 0 && (
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => dispatch({ type: "startWeakRound", now: Date.now() })}
          >
            <RotateCcw size={18} aria-hidden="true" /> Review weak kanji
          </button>
        )}
        {(state.deckId === "hiragana" || state.deckId === "katakana") && state.mistakes.length > 0 && (
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => dispatch({ type: "startWeakRound", now: Date.now() })}
          >
            <RotateCcw size={18} aria-hidden="true" /> Review weak kana
          </button>
        )}
        {state.deckId === "vocab-opposites" && state.mistakes.length > 0 && (
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => dispatch({ type: "startWeakRound", now: Date.now() })}
          >
            <RotateCcw size={18} aria-hidden="true" /> Review weak words
          </button>
        )}
        {state.roundConfig?.customSet && (
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() => dispatch({ type: "openCustomSet" })}
          >
            <ListChecks size={18} aria-hidden="true" /> Edit selection
          </button>
        )}
        {state.roundConfig?.customSet && state.mistakes.length > 0 && (
          <button
            type="button"
            className="btn-secondary tactile"
            onClick={() =>
              dispatch({
                type: "startCustomLearn",
                now: Date.now(),
                ids: [...new Set(state.mistakes.map((m) => m.itemId))],
              })
            }
          >
            <BookOpen size={18} aria-hidden="true" /> Study missed again
          </button>
        )}
      </div>
      <p className="summary__keys">Press Enter to play again · R to restart · Esc for lobby</p>
    </main>
  );
}
