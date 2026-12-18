"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { RefreshCw, RotateCcw } from "lucide-react";
import { cardGradeFeedback, recallTextFeedback, applyFeedback } from "../game/feedback";
import { speakJapanese } from "../game/speech";
import { kanjiCombinedLevel } from "../game/mastery";
import { FlashcardCard } from "./FlashcardCard";
import type { AppAction, AppState } from "../types";

interface FlashcardScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
}

const ADVANCE_MS_FLIP = 700;
const ADVANCE_MS_TYPE = 900;

function subscribeMedia(query: string) {
  return (onChange: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  };
}

function mediaSnapshot(query: string) {
  return () => window.matchMedia(query).matches;
}

function noServerSnapshot() {
  return false;
}

const COMPACT_QUERY = "(max-width: 639.98px)";

export function FlashcardScreen({ state, dispatch }: FlashcardScreenProps) {
  const question = state.questions[state.currentIndex] ?? null;
  const nextQuestion = state.questions[state.currentIndex + 1] ?? null;
  const isType = state.flashcardConfig?.challengeMode === "type";
  const [flipped, setFlipped] = useState(false);
  const [input, setInput] = useState("");
  const [exitDirection, setExitDirection] = useState<1 | -1 | null>(null);
  const [hintDone, setHintDone] = useState(false);
  // render-time reset when the card changes (React "adjust state during
  // render" pattern — avoids a cascading effect render)
  const cardKey = `${state.roundId}:${state.currentIndex}`;
  const [seenCardKey, setSeenCardKey] = useState(cardKey);
  if (seenCardKey !== cardKey) {
    setSeenCardKey(cardKey);
    setFlipped(false);
    setInput("");
    setExitDirection(null);
  }
  const [keyboardInset, setKeyboardInset] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const isCompact = useSyncExternalStore(
    subscribeMedia(COMPACT_QUERY),
    mediaSnapshot(COMPACT_QUERY),
    noServerSnapshot,
  );

  const showingBack = flipped || state.committed;
  const locked = state.committed || state.roundEnded;

  const onFlip = () => {
    // type-challenge cards can't be peeked — commit or "show answer" only
    if (locked || state.committed || isType) return;
    setHintDone(true);
    navigator.vibrate?.(8);
    setFlipped((value) => !value);
  };

  const onGrade = (correct: boolean, direction?: 1 | -1) => {
    const feedback = cardGradeFeedback(state, correct);
    if (!feedback) return;
    setExitDirection(direction ?? (correct ? 1 : -1));
    setHintDone(true);
    applyFeedback(feedback, dispatch);
  };

  // auto-advance after the grade/answer flash
  useEffect(() => {
    if (!state.committed || state.roundEnded) return;
    const timer = window.setTimeout(() => {
      dispatch({ type: "advance", now: Date.now() });
    }, isType ? ADVANCE_MS_TYPE : isCompact ? 900 : ADVANCE_MS_FLIP);
    return () => window.clearTimeout(timer);
  }, [state.committed, state.roundEnded, state.currentIndex, isType, isCompact, dispatch]);

  // keep the type input focused while a round is live
  useEffect(() => {
    if (isType && !state.committed) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [isType, state.committed, state.currentIndex]);

  // clear the on-screen keyboard with the input row (typer pattern)
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      setKeyboardInset(Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop));
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);

  // keyboard: Space flips (flip mode), ←/→ grades, S speaks, Enter submits
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (!question || state.roundEnded) return;

      if (event.key === " ") {
        event.preventDefault();
        if (!isType) onFlip();
      } else if ((event.key === "s" || event.key === "S" || event.key === "a" || event.key === "A") && question.speak) {
        speakJapanese(question.speak);
      } else if (!isType && showingBack && !state.committed) {
        if (event.key === "ArrowLeft" || event.key === "1") {
          event.preventDefault();
          onGrade(false, -1);
        } else if (event.key === "ArrowRight" || event.key === "2") {
          event.preventDefault();
          onGrade(true, 1);
        }
      } else if (isType && event.key === "Enter" && !state.committed) {
        event.preventDefault();
        submitText();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question, state.roundEnded, state.committed, isType, showingBack, state, dispatch]);

  // auto-speak the pronunciation once per card when the back face reveals
  // (flip reveal, or the committed answer in type mode)
  const autoSpeak = state.flashcardConfig?.autoSpeak ?? false;
  const lastSpokeKey = useRef<string | null>(null);
  useEffect(() => {
    if (!autoSpeak || !showingBack || !question?.speak || !state.soundOn) return;
    if (lastSpokeKey.current === cardKey) return;
    lastSpokeKey.current = cardKey;
    speakJapanese(question.speak);
  }, [autoSpeak, showingBack, question, cardKey, state.soundOn]);

  if (!question) return null;

  // mastery pips on the back face — resolved through originDeckId so mixed
  // sessions credit the deck each card belongs to
  const masteryDeck = question.originDeckId ?? state.deckId;
  const masteryLevel =
    masteryDeck === "kanji-n5"
      ? kanjiCombinedLevel(state.kanjiMastery[question.itemId])
      : masteryDeck === "vocab-opposites"
        ? (state.vocabMastery[question.itemId]?.level ?? 0)
        : masteryDeck === "hiragana" || masteryDeck === "katakana"
          ? (state.kanaMastery[question.itemId]?.level ?? 0)
          : null;

  // unique cards self-graded "Again" this round
  const againCount = new Set(
    state.answers.filter((answer) => !answer.isCorrect).map((answer) => answer.itemId),
  ).size;

  const revealText = question.freeTextCanonical ?? question.answerLabel;

  function submitText() {
    const feedback = recallTextFeedback(state, input);
    if (feedback) {
      applyFeedback(feedback, dispatch);
      setInput("");
    }
  }

  function showAnswer() {
    const feedback = cardGradeFeedback(state, false);
    if (feedback) applyFeedback(feedback, dispatch);
  }

  const canGrade = showingBack && !state.committed && !isType && !state.roundEnded;
  const canFlip = !locked && !isType;
  const hintText = hintDone
    ? null
    : showingBack
      ? "Swipe right = Got it · swipe left = Again"
      : "Tap card to flip";
  const missed = state.committed && state.lastPick && !state.lastPick.isCorrect;

  return (
    <main
      className={`screen flashcard-screen${missed ? " flashcard-screen--shake" : ""}`}
      style={isType && keyboardInset > 0 ? { paddingBottom: keyboardInset } : undefined}
    >
      <div className="flashcard-shell">
        <div className="flashcard-stage">
          <FlashcardCard
            key={cardKey}
            question={question}
            nextQuestion={isType ? null : nextQuestion}
            flipped={showingBack}
            canSwipe={canGrade}
            canFlip={canFlip}
            exitDirection={exitDirection}
            masteryLevel={masteryLevel}
            onTapFlip={onFlip}
            onSwipeGrade={(correct) => onGrade(correct)}
          />
          {!isType && (
            <>
              <p className="flashcard-hint flashcard-face__hint" aria-live="polite">
                {hintText ?? ""}
              </p>
              {againCount > 0 && (
                <p className="flashcard-again">
                  ↺ {againCount} card{againCount === 1 ? "" : "s"} marked Again
                </p>
              )}
              {!hintDone && (
                <p className="flashcard-keys">
                  <kbd>Space</kbd> flip · <kbd>←</kbd>/<kbd>1</kbd> Again · <kbd>→</kbd>/<kbd>2</kbd>{" "}
                  Got it · <kbd>S</kbd>/<kbd>A</kbd> sound
                </p>
              )}
            </>
          )}
        </div>

        {isType ? (
          <form
            className="flashcard-type"
            onSubmit={(event) => {
              event.preventDefault();
              submitText();
            }}
          >
            <input
              ref={inputRef}
              className="typer-input flashcard-type__input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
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
              placeholder={question.typePrompt ?? "type your answer"}
              aria-label={`Answer for ${question.itemLabel}`}
            />
            <button
              type="submit"
              className="btn-primary tactile flashcard-type__submit"
              disabled={state.committed || input.trim().length === 0}
            >
              Answer
            </button>
          </form>
        ) : (
          <div className="flashcard-actions" role="group" aria-label="Flashcard actions">
            <button
              type="button"
              className="btn-secondary tactile flashcard-grade__again"
              disabled={!canGrade}
              onClick={() => onGrade(false, -1)}
            >
              <RotateCcw size={16} aria-hidden="true" /> Again
            </button>
            <button
              type="button"
              className="btn-secondary tactile flashcard-grade__flip"
              disabled={!canFlip}
              onClick={onFlip}
            >
              <RefreshCw size={16} aria-hidden="true" /> Flip
            </button>
            <button
              type="button"
              className="btn-primary tactile flashcard-grade__gotit"
              disabled={!canGrade}
              onClick={() => onGrade(true, 1)}
            >
              Got it
            </button>
          </div>
        )}

        {isType && !state.committed && !state.roundEnded && (
          <button type="button" className="link-back flashcard-show-answer" onClick={showAnswer}>
            Show answer
          </button>
        )}

        {state.committed && state.lastPick && (
          <p
            className={`game-feedback${state.lastPick.isCorrect ? " game-feedback--correct" : " game-feedback--wrong"}`}
            role="status"
          >
            {state.lastPick.isCorrect
              ? "Nice recall!"
              : isType
                ? `Answer: ${revealText}`
                : `Missed — ${revealText}`}
          </p>
        )}
      </div>
    </main>
  );
}
