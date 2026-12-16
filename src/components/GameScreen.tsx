"use client";

import { useEffect, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { answerFeedback, applyFeedback, recallTextFeedback } from "../game/feedback";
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
  const timerMs = state.roundConfig?.timerMs ?? 0;
  const [now, setNow] = useState(() => Date.now());
  // typed practice questions (Type Romaji mistakes) have no options — the
  // player types romaji and checkRecallText validates against the accepted set
  const isTyped = (question?.freeTextAccepted?.length ?? 0) > 0;
  const [typedInput, setTypedInput] = useState("");
  const typedInputRef = useRef<HTMLInputElement>(null);
  const typedKey = `${state.roundId}:${state.currentIndex}`;
  const [seenTypedKey, setSeenTypedKey] = useState(typedKey);
  if (seenTypedKey !== typedKey) {
    setSeenTypedKey(typedKey);
    setTypedInput("");
  }

  useEffect(() => {
    if (isTyped && !state.committed) typedInputRef.current?.focus({ preventScroll: true });
  }, [isTyped, state.committed, state.currentIndex]);

  // auto-advance after the answer flash
  useEffect(() => {
    if (!state.committed || state.roundEnded) return;
    const timer = window.setTimeout(() => {
      dispatch({ type: "advance", now: Date.now() });
    }, ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [state.committed, state.roundEnded, state.currentIndex, dispatch]);

  // timer bar refresh
  useEffect(() => {
    if (!state.questionDeadline || state.committed) return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [state.questionDeadline, state.committed]);

  // listening questions: auto-play the prompt audio once per question
  const listenKey = question ? `${state.roundId}:${state.currentIndex}` : null;
  useEffect(() => {
    if (question?.listen && question.speak && !state.committed) {
      speakJapanese(question.speak);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by question position, not object identity
  }, [listenKey, state.committed]);

  if (!question) return null;

  const timeLeft = state.questionDeadline ? Math.max(0, state.questionDeadline - now) : 0;
  const timerRatio = timerMs > 0 ? timeLeft / timerMs : 0;
  const ramp = state.roundConfig?.ramp ?? null;
  const rampActive = ramp !== null && state.rampSize < state.questions.length;

  function pick(optionIndex: number) {
    const feedback = answerFeedback(state, optionIndex);
    if (feedback) applyFeedback(feedback, dispatch);
  }

  function submitTyped() {
    const feedback = recallTextFeedback(state, typedInput);
    if (feedback) {
      applyFeedback(feedback, dispatch);
      setTypedInput("");
    }
  }

  return (
    <main className={`screen game-screen${isSurvival ? " game-screen--survival" : ""}`}>
      <section className="prompt-card" aria-live="polite">
        <div className="prompt-card__main">
          <p className="prompt-card__glyph font-kana">{question.prompt}</p>
          {question.promptHint && <p className="prompt-card__hint">{question.promptHint}</p>}
          {state.committed && question.revealKana && (
            <p className="prompt-card__hint prompt-card__reveal">
              {question.listen ? `${question.itemId} · ` : ""}
              {question.revealKana} · {question.answerLabel}
            </p>
          )}
        </div>
        {question.speak && (question.listen || state.committed || question.kind !== "reading") && (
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

      {timerMs > 0 && !state.committed && (
        <div
          className={`timer-bar${timeLeft < timerMs * 0.3 ? " timer-bar--low" : ""}`}
          role="timer"
          aria-label={`${Math.ceil(timeLeft / 1000)} seconds left`}
        >
          <span className="timer-bar__fill" style={{ width: `${Math.round(timerRatio * 100)}%` }} />
        </div>
      )}

      {rampActive && (
        <p className="ramp-note">
          Ramp · {state.rampSize}/{state.questions.length} dealt · +{ramp.step} every {ramp.every}{" "}
          correct
        </p>
      )}

      {isTyped ? (
        <form
          className="mp-practice-type"
          onSubmit={(event) => {
            event.preventDefault();
            submitTyped();
          }}
        >
          <input
            ref={typedInputRef}
            className="typer-input mp-practice-type__input"
            value={typedInput}
            onChange={(event) => setTypedInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && event.nativeEvent.isComposing) {
                event.preventDefault();
              }
            }}
            disabled={state.committed}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            inputMode="text"
            placeholder={question.typePrompt ?? "type the romaji"}
            aria-label={`Romaji answer for ${question.itemLabel}`}
          />
          <button
            type="submit"
            className="btn-primary tactile mp-practice-type__submit"
            disabled={state.committed || typedInput.trim().length === 0}
          >
            Answer
          </button>
        </form>
      ) : (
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
                <span className="option-btn__key" aria-hidden="true">
                  {index + 1}
                </span>
                <span className="option-btn__label">{option}</span>
              </button>
            );
          })}
        </section>
      )}

      {state.committed && state.lastPick && (
        <p
          className={`game-feedback${state.lastPick.isCorrect ? " game-feedback--correct" : " game-feedback--wrong"}`}
          role="status"
        >
          {state.lastPick.isCorrect
            ? "Correct!"
            : isTyped
              ? `Answer: ${question.freeTextCanonical ?? question.answerLabel}`
              : state.lastPick.optionIndex === -1
                ? "Time's up!"
                : `Wrong — answer: ${question.answerLabel}`}
        </p>
      )}
      {state.committed && isTyped && (question.freeTextAccepted?.length ?? 0) > 1 && (
        <p className="mp-review__accepted">
          Accepted readings: {question.freeTextAccepted?.join(", ")}
        </p>
      )}
    </main>
  );
}
