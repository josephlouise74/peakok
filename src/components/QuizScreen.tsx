"use client";

import { useEffect, useRef, useState } from "react";
import { PromptCard } from "./PromptCard";
import { StatsBar } from "./StatsBar";
import { KanaGrid } from "./KanaGrid";
import type { GameAction, GameState } from "../types";

interface QuizScreenProps {
  state: GameState;
  dispatch: (action: GameAction) => void;
  onExit: () => void;
}

export function QuizScreen({ state, dispatch, onExit }: QuizScreenProps) {
  const [confirmGiveUp, setConfirmGiveUp] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        dispatch({ type: "select", index: Math.max(0, state.currentIndex - 1) });
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        dispatch({ type: "select", index: Math.min(state.sequence.length - 1, state.currentIndex + 1) });
      } else if (event.key === "Escape") {
        event.preventDefault();
        setConfirmGiveUp(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dispatch, state.currentIndex, state.sequence.length]);

  useEffect(() => {
    if (!confirmGiveUp) return;
    const firstButton = dialogRef.current?.querySelector<HTMLButtonElement>("button");
    firstButton?.focus();
  }, [confirmGiveUp]);

  return (
    <main className="quiz-screen">
      <StatsBar state={state} />
      <PromptCard
        state={state}
        onSelect={(index) => dispatch({ type: "select", index })}
        onFinish={() => dispatch({ type: "finish" })}
      />
      <KanaGrid
        state={state}
        onAnswer={(entryId) => dispatch({ type: "answer", entryId })}
        onWrong={(entryId) => dispatch({ type: "wrong", entryId })}
      />
      <footer className="quiz-footer">
        <button type="button" className="secondary-button" onClick={onExit}>Quit</button>
        <button type="button" className="danger-button" onClick={() => setConfirmGiveUp(true)}>Give up</button>
      </footer>

      {confirmGiveUp && (
        <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setConfirmGiveUp(false);
        }}>
          <div ref={dialogRef} className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="give-up-title" aria-describedby="give-up-description">
            <h2 id="give-up-title">Give up this run?</h2>
            <p id="give-up-description">Unanswered tiles will be revealed and the run will end.</p>
            <div className="dialog-actions">
              <button type="button" className="secondary-button" onClick={() => setConfirmGiveUp(false)}>Keep playing</button>
              <button
                type="button"
                className="danger-button"
                onClick={() => {
                  setConfirmGiveUp(false);
                  dispatch({ type: "giveUp", now: Date.now() });
                }}
              >
                Give up
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
