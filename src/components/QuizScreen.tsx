"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { ChevronLeft, ChevronRight, GraduationCap, PartyPopper, Pause, Play } from "lucide-react";
import { Confetti } from "./Confetti";
import { KanaGrid } from "./KanaGrid";
import { LearnChart } from "./LearnChart";
import { formatClock, isAcceptedAnswer, scoreForAnswers, timeUsedSeconds } from "../game/logic";
import type { QuizAction, QuizState } from "../types";

interface QuizScreenProps {
  state: QuizState;
  dispatch: (action: QuizAction) => void;
}

function endReasonLabel(reason: QuizState["endReason"]): string {
  if (reason === "completed") return "Completed";
  if (reason === "timedOut") return "Time expired";
  return "Given up";
}

const COMPACT_MEDIA_QUERY = "(max-width: 639.98px)";

// tracks the compact breakpoint so the grid can switch between 2 and 4 columns
function subscribeToCompactViewport(onChange: () => void): () => void {
  const mediaQuery = window.matchMedia(COMPACT_MEDIA_QUERY);
  mediaQuery.addEventListener("change", onChange);
  return () => mediaQuery.removeEventListener("change", onChange);
}

function useIsCompactViewport(): boolean {
  return useSyncExternalStore(
    subscribeToCompactViewport,
    () => window.matchMedia(COMPACT_MEDIA_QUERY).matches,
    () => false,
  );
}

// measures the on-screen keyboard through visualViewport so the page can pad
// itself and keep the sticky bar and current row reachable while typing
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      setInset(Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop));
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

// mousedown preventDefault keeps focus (and the mobile keyboard) inside the input
function keepInputFocus(event: ReactMouseEvent<HTMLElement>) {
  event.preventDefault();
}

export function QuizScreen({ state, dispatch }: QuizScreenProps) {
  const [input, setInput] = useState("");
  const [learnOpen, setLearnOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const currentEntry = state.order[state.currentIndex] ?? null;
  const score = scoreForAnswers(state.answers);
  const total = state.order.length;
  const isPlaying = state.status === "playing";
  const isPaused = state.status === "paused";
  const showGameControls = isPlaying || isPaused;
  const isCompact = useIsCompactViewport();
  const keyboardInset = useKeyboardInset();
  // only highlight a row while the game is live; ended/idle grids stay flat
  const highlightId = showGameControls ? currentEntry?.id ?? null : null;

  useEffect(() => {
    if (state.status === "playing") {
      inputRef.current?.focus();
    }
  }, [state.status, state.currentIndex]);

  // keep the highlighted row centered as the prompt moves; scrollIntoView
  // never moves focus, so the keyboard stays open on auto-advance
  useEffect(() => {
    if (state.status !== "playing") return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.querySelector(".quiz-row.is-current")?.scrollIntoView({
      block: "center",
      behavior: reduceMotion ? "auto" : "smooth",
    });
  }, [state.status, state.currentIndex]);

  useEffect(() => {
    if (!learnOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLearnOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    dialogRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [learnOpen]);

  function clearInputAndDispatch(action: QuizAction) {
    setInput("");
    dispatch(action);
  }

  function navigateAndFocus(action: QuizAction) {
    clearInputAndDispatch(action);
    inputRef.current?.focus();
  }

  function handleInputChange(value: string) {
    if (isPlaying && currentEntry && !state.answers[currentEntry.id] && isAcceptedAnswer(currentEntry, value)) {
      // a short buzz makes each correct keystroke feel rewarding on phones
      window.navigator.vibrate?.(12);
      clearInputAndDispatch({ type: "answer", value });
      return;
    }
    setInput(value);
  }

  // stable identity keeps the memoized grid from re-rendering on timer ticks
  const handleSelectRow = useCallback((index: number) => {
    setInput("");
    dispatch({ type: "select", index });
    inputRef.current?.focus();
  }, [dispatch]);

  return (
    <main
      className="quiz-screen"
      style={{ paddingBottom: `calc(max(0.75rem, env(safe-area-inset-bottom)) + ${keyboardInset}px)` }}
    >
      <header className="quiz-topbar">
        {showGameControls ? (
          <>
            <div className="quiz-topbar__controls">
              <button
                type="button"
                className="quiz-nav-button"
                aria-label="Previous unanswered"
                disabled={!isPlaying}
                onMouseDown={keepInputFocus}
                onClick={() => navigateAndFocus({ type: "previous" })}
              >
                <ChevronLeft size={22} aria-hidden="true" />
              </button>
              <div className="quiz-answer-wrap">
                <label className="quiz-prompt" htmlFor="romaji-input">
                  {currentEntry ? `${currentEntry.kana}:` : ""}
                </label>
                <input
                  id="romaji-input"
                  ref={inputRef}
                  className="quiz-input"
                  value={input}
                  onChange={(event) => handleInputChange(event.target.value)}
                  disabled={!isPlaying}
                  autoFocus
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  inputMode="text"
                  enterKeyHint="next"
                  spellCheck={false}
                  placeholder="type romaji"
                  aria-label={`Romaji for ${currentEntry?.kana ?? "current character"}`}
                />
              </div>
              <button
                type="button"
                className="quiz-nav-button"
                aria-label="Next unanswered"
                disabled={!isPlaying}
                onMouseDown={keepInputFocus}
                onClick={() => navigateAndFocus({ type: "next" })}
              >
                <ChevronRight size={22} aria-hidden="true" />
              </button>
            </div>
            <span className="quiz-prompt quiz-prompt--mobile" aria-hidden="true">
              {currentEntry ? `${currentEntry.kana}:` : ""}
            </span>
            <div className="quiz-topbar__stats">
              <div className="quiz-stat"><span>Score</span><strong key={score}>{score}/{total}</strong></div>
              <button
                type="button"
                className="quiz-pause-button"
                aria-label={isPaused ? "Resume" : "Pause"}
                onMouseDown={keepInputFocus}
                onClick={() => dispatch({ type: isPaused ? "resume" : "pause" })}
              >
                {isPaused ? <Play size={18} aria-hidden="true" /> : <Pause size={18} aria-hidden="true" />}
              </button>
              <div className="quiz-timer-group">
                <div className="quiz-stat"><span>Timer</span><strong>{formatClock(state.secondsLeft)}</strong></div>
                <button type="button" className="quiz-give-up" onClick={() => clearInputAndDispatch({ type: "giveUp" })}>
                  Give Up
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="quiz-topbar__start">
              <button type="button" className="play-button quiz-play-button" onClick={() => clearInputAndDispatch({ type: "start" })}>
                PLAY QUIZ
              </button>
              <button type="button" className="quiz-learn-button" onClick={() => setLearnOpen(true)}>
                <GraduationCap size={18} aria-hidden="true" />
                Learn
              </button>
            </div>
            <div className="quiz-topbar__stats">
              <div className="quiz-stat"><span>Score</span><strong>{score}/{total}</strong></div>
              <div className="quiz-stat"><span>Timer</span><strong>{formatClock(state.secondsLeft)}</strong></div>
            </div>
          </>
        )}
      </header>

      {state.status === "ended" && (
        <div className="quiz-end-banner" role="status">
          {state.endReason === "completed" && <PartyPopper size={20} aria-hidden="true" />}
          <strong>{endReasonLabel(state.endReason)}</strong>
          <span>{score}/{total}</span>
          <span>Time used {formatClock(timeUsedSeconds(state.secondsLeft))}</span>
        </div>
      )}

      {state.status === "ended" && state.endReason === "completed" && <Confetti />}

      <KanaGrid
        answers={state.answers}
        columnCount={isCompact ? 2 : 4}
        highlightId={highlightId}
        onSelect={handleSelectRow}
        order={state.order}
        status={state.status}
      />

      {learnOpen && (
        <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setLearnOpen(false);
        }}>
          <div ref={dialogRef} className="confirm-dialog learn-dialog" role="dialog" aria-modal="true" aria-labelledby="learn-title">
            <h2 id="learn-title">Hiragana study chart</h2>
            <LearnChart />
            <div className="dialog-actions learn-actions">
              <button type="button" className="secondary-button" onClick={() => setLearnOpen(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
