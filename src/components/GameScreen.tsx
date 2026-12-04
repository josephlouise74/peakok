"use client";

import { useEffect } from "react";
import { Volume2 } from "lucide-react";
import { SURVIVAL_TARGET_CORRECT } from "../data/decks";
import { answerFeedback, applyFeedback } from "../game/feedback";
import { speakJapanese } from "../game/speech";
import type { AppAction, AppState } from "../types";

interface GameScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
}

const ADVANCE_MS = 600;

export function GameScreen({ state, dispatch }: GameScreenProps) {
  const question = state.questions[state.currentIndex] ?? null;
  const isSurvival = state.mode === "survival";

  // auto-advance after the answer flash
  useEffect(() => {
    if (!state.committed || state.roundEnded) return;
    const timer = window.setTimeout(() => {
      dispatch({ type: "advance", now: Date.now() });
    }, ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [state.committed, state.roundEnded, state.currentIndex, dispatch]);

  if (!question) return null;

  function pick(optionIndex: number) {
    const feedback = answerFeedback(state, optionIndex);
    if (feedback) applyFeedback(feedback, dispatch);
  }

  return (
    <main className={`screen game-screen${isSurvival ? " game-screen--survival" : ""}`}>
      <div className="game-progress">
        {isSurvival ? (
          <span>
            Correct {state.correctCount}/{SURVIVAL_TARGET_CORRECT}
          </span>
        ) : (
          <span>
            Question {state.currentIndex + 1}/{state.questions.length}
          </span>
        )}
        <span className="game-progress__score">Score {state.score}</span>
      </div>

      <section className="prompt-card" aria-live="polite">
        <div className="prompt-card__main">
          <p className="prompt-card__glyph font-kana">{question.prompt}</p>
          {question.promptHint && <p className="prompt-card__hint">{question.promptHint}</p>}
        </div>
        {question.speak && (
          <button
            type="button"
            className="icon-button"
            aria-label="Play pronunciation"
            onClick={() => speakJapanese(question.speak ?? "")}
          >
            <Volume2 size={20} aria-hidden="true" />
          </button>
        )}
      </section>

      <section className="options" role="group" aria-label="Answer options">
        {question.options.map((option, index) => {
          let cls = "option-btn tactile";
          if (state.committed && state.lastPick) {
            if (index === question.answerIndex) cls += " is-correct";
            else if (index === state.lastPick.optionIndex) cls += " is-wrong";
            else cls += " is-dim";
          }
          return (
            <button
              key={`${question.itemId}-${index}`}
              type="button"
              className={cls}
              disabled={state.committed}
              onClick={() => pick(index)}
            >
              <span className="option-btn__key" aria-hidden="true">{index + 1}</span>
              <span className="option-btn__label">{option}</span>
            </button>
          );
        })}
      </section>

      {state.committed && state.lastPick && (
        <p className={`game-feedback${state.lastPick.isCorrect ? " game-feedback--correct" : " game-feedback--wrong"}`} role="status">
          {state.lastPick.isCorrect ? "Correct!" : `Wrong — answer: ${question.answerLabel}`}
        </p>
      )}
    </main>
  );
}
