"use client";

import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
  Grid3x3,
  PartyPopper,
  Pause,
  Play,
  RotateCcw,
  X,
} from "lucide-react";
import { Confetti } from "./Confetti";
import { buildTyperPool } from "../data/typer";
import { getDeck } from "../data/decks";
import {
  columnsForOrder,
  formatClock,
  isAcceptedRomajiAnswer,
  nextUnansweredIndex,
  scoreForAnswers,
  shuffle,
  timeUsedSeconds,
  typeRomajiSeconds,
  TYPE_ROMAJI_COLUMNS,
  TYPE_ROMAJI_COMPACT_COLUMNS,
} from "../game/logic";
import { buildTyperSession, type GameSessionRecord } from "../game/history";
import type { AppAction, DeckId, TypeRomajiEntry } from "../types";

const COMPACT_QUERY = "(max-width: 639.98px)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

type TyperStatus = "idle" | "playing" | "paused" | "ended";
type TyperEndReason = "completed" | "timedOut" | "gaveUp";

interface TyperState {
  status: TyperStatus;
  pool: readonly TypeRomajiEntry[];
  order: readonly TypeRomajiEntry[];
  answers: Record<string, string>;
  currentIndex: number;
  secondsLeft: number;
  totalSeconds: number;
  endReason: TyperEndReason | null;
}

type TyperAction =
  | { type: "start"; random?: () => number }
  | { type: "answer"; value: string }
  | { type: "select"; index: number }
  | { type: "next" }
  | { type: "previous" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "giveUp" }
  | { type: "tick" };

function freshState(
  status: TyperStatus,
  pool: readonly TypeRomajiEntry[],
  totalSeconds: number,
  random: () => number = Math.random,
): TyperState {
  return {
    status,
    pool,
    order: shuffle(pool, random),
    answers: {},
    currentIndex: 0,
    secondsLeft: totalSeconds,
    totalSeconds,
    endReason: null,
  };
}

function typerReducer(state: TyperState, action: TyperAction): TyperState {
  switch (action.type) {
    case "start":
      return freshState("playing", state.pool, state.totalSeconds, action.random);
    case "answer": {
      if (state.status !== "playing") return state;
      const entry = state.order[state.currentIndex];
      if (!entry || state.answers[entry.id] || !isAcceptedRomajiAnswer(entry, action.value))
        return state;
      const answers = { ...state.answers, [entry.id]: entry.canonical };
      const nextIndex = nextUnansweredIndex(state.order, answers, state.currentIndex, 1);
      if (nextIndex === null) return { ...state, answers, status: "ended", endReason: "completed" };
      return { ...state, answers, currentIndex: nextIndex };
    }
    case "select": {
      if (state.status !== "playing") return state;
      const entry = state.order[action.index];
      if (!entry || state.answers[entry.id]) return state;
      return { ...state, currentIndex: action.index };
    }
    case "next": {
      if (state.status !== "playing") return state;
      const index = nextUnansweredIndex(state.order, state.answers, state.currentIndex, 1);
      return index === null ? state : { ...state, currentIndex: index };
    }
    case "previous": {
      if (state.status !== "playing") return state;
      const index = nextUnansweredIndex(state.order, state.answers, state.currentIndex, -1);
      return index === null ? state : { ...state, currentIndex: index };
    }
    case "pause":
      return state.status === "playing" ? { ...state, status: "paused" } : state;
    case "resume":
      return state.status === "paused" ? { ...state, status: "playing" } : state;
    case "giveUp":
      return state.status === "playing" || state.status === "paused"
        ? { ...state, status: "ended", endReason: "gaveUp" }
        : state;
    case "tick": {
      if (state.status !== "playing") return state;
      const secondsLeft = Math.max(0, state.secondsLeft - 1);
      if (secondsLeft <= 0) {
        return { ...state, secondsLeft: 0, status: "ended", endReason: "timedOut" };
      }
      return { ...state, secondsLeft };
    }
    default:
      return state;
  }
}

function endReasonLabel(reason: TyperEndReason | null): string {
  if (reason === "completed") return "Completed";
  if (reason === "timedOut") return "Time expired";
  return "Given up";
}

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

interface TypeRomajiScreenProps {
  deckId: DeckId | null;
  includeDakuten: boolean;
  dispatch: (action: AppAction) => void;
  /** called once per finished/abandoned typer attempt for game history */
  onSession?: (record: GameSessionRecord) => void;
}

export function TypeRomajiScreen({
  deckId,
  includeDakuten,
  dispatch,
  onSession,
}: TypeRomajiScreenProps) {
  const pool = useMemo(
    () => (deckId ? buildTyperPool(deckId, includeDakuten) : []),
    [deckId, includeDakuten],
  );
  const totalSeconds = deckId ? typeRomajiSeconds(deckId) : 0;
  const glyphLabel = deckId === "kanji-n5" ? "Kanji" : deckId ? getDeck(deckId).name : "Kana";
  const isKanjiDeck = deckId === "kanji-n5";

  const [state, typerDispatch] = useReducer(typerReducer, null, () =>
    freshState("idle", pool, totalSeconds),
  );
  const [input, setInput] = useState("");
  const [tableOpen, setTableOpen] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  // game-history instrumentation: one record per attempt. A new attempt is
  // detected by a fresh `order` array (freshState shuffles on every start).
  const sessionRef = useRef<{ startedAt: number | null; ended: boolean }>({
    startedAt: null,
    ended: false,
  });
  const orderRef = useRef(state.order);
  const latestRef = useRef(state);
  const onSessionRef = useRef(onSession);
  useEffect(() => {
    latestRef.current = state;
    onSessionRef.current = onSession;
  });
  const isCompact = useSyncExternalStore(
    subscribeMedia(COMPACT_QUERY),
    mediaSnapshot(COMPACT_QUERY),
    noServerSnapshot,
  );

  const currentEntry = state.order[state.currentIndex] ?? null;
  const score = scoreForAnswers(state.answers);
  const total = state.order.length;
  const isPlaying = state.status === "playing";
  const isPaused = state.status === "paused";
  const showGameControls = isPlaying || isPaused;
  const highlightId = showGameControls ? (currentEntry?.id ?? null) : null;
  const columnCount = isCompact ? TYPE_ROMAJI_COMPACT_COLUMNS : TYPE_ROMAJI_COLUMNS;
  const poolEmpty = state.pool.length === 0;
  const keyboardCompact = isCompact && keyboardInset > 150;

  // keep the romaji input focused while a round is live (auto-advance,
  // resume, closing the character table)
  useEffect(() => {
    if (state.status === "playing" && !tableOpen) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [state.status, state.currentIndex, tableOpen]);

  // keep the highlighted row visible inside the table dialog
  useEffect(() => {
    if (!showGameControls || !tableOpen || !gridRef.current) return;
    const row = gridRef.current.querySelector<HTMLElement>(
      `[data-row-index="${state.currentIndex}"]`,
    );
    if (!row) return;
    const reduceMotion = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    row.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
  }, [state.currentIndex, showGameControls, tableOpen]);

  // collapsing answered rows shifts content above the current row; re-align
  // once the collapse transition has finished so it never slides under the bar
  useEffect(() => {
    if (!showGameControls) return;
    const id = window.setTimeout(() => {
      const row = gridRef.current?.querySelector<HTMLElement>(
        `[data-row-index="${state.currentIndex}"]`,
      );
      row?.scrollIntoView({ block: "start", behavior: "auto" });
    }, 260);
    return () => window.clearTimeout(id);
  }, [score, showGameControls, state.currentIndex]);

  // single countdown interval, only while playing
  useEffect(() => {
    if (state.status !== "playing") return;
    const id = window.setInterval(() => typerDispatch({ type: "tick" }), 1000);
    return () => window.clearInterval(id);
  }, [state.status]);

  // record a session when an attempt ends (completed / timedOut / gaveUp)
  useEffect(() => {
    const session = sessionRef.current;
    if (state.status === "playing") {
      if (orderRef.current !== state.order || session.startedAt === null || session.ended) {
        orderRef.current = state.order;
        session.startedAt = Date.now();
        session.ended = false;
      }
      return;
    }
    if (
      state.status === "ended" &&
      !session.ended &&
      session.startedAt !== null &&
      deckId &&
      onSessionRef.current
    ) {
      session.ended = true;
      const endReason =
        state.endReason === "completed"
          ? "completed"
          : state.endReason === "timedOut"
            ? "timed_out"
            : "gave_up";
      onSessionRef.current(
        buildTyperSession({
          deckId,
          includeDakuten,
          startedAt: session.startedAt,
          endedAt: Date.now(),
          status: "completed",
          endReason,
          totalSeconds,
          order: state.order,
          answers: state.answers,
        }),
      );
    }
  }, [
    state.status,
    state.endReason,
    state.order,
    state.answers,
    deckId,
    includeDakuten,
    totalSeconds,
  ]);

  // leaving mid-attempt (Esc, deck switch) records an abandoned session
  useEffect(() => {
    const session = sessionRef.current;
    return () => {
      const latest = latestRef.current;
      if (
        (latest.status === "playing" || latest.status === "paused") &&
        session.startedAt !== null &&
        !session.ended &&
        deckId &&
        onSessionRef.current
      ) {
        onSessionRef.current(
          buildTyperSession({
            deckId,
            includeDakuten,
            startedAt: session.startedAt,
            endedAt: Date.now(),
            status: "abandoned",
            endReason: "explicit_exit",
            totalSeconds,
            order: latest.order,
            answers: latest.answers,
          }),
        );
      }
    };
  }, [deckId, includeDakuten, totalSeconds]);

  // track the on-screen keyboard so the sticky bar clears it
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      setKeyboardInset(inset);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);

  // Esc closes the table first (Base UI dialog), then steps back to the
  // deck screen; R restarts, but never while typing or the table is open
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (tableOpen) return;
      if (event.key === "Escape") {
        dispatch({ type: "navigate", screen: "deck" });
        return;
      }
      if (event.key !== "r" && event.key !== "R") return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (state.status === "idle" || poolEmpty) return;
      setInput("");
      setTableOpen(false);
      typerDispatch({ type: "start" });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dispatch, tableOpen, state.status, poolEmpty]);

  function startGame() {
    if (poolEmpty) return;
    setInput("");
    setTableOpen(false);
    typerDispatch({ type: "start" });
  }

  function handleInputChange(value: string) {
    if (
      isPlaying &&
      currentEntry &&
      !state.answers[currentEntry.id] &&
      isAcceptedRomajiAnswer(currentEntry, value)
    ) {
      window.navigator.vibrate?.(12);
      setInput("");
      typerDispatch({ type: "answer", value });
      return;
    }
    setInput(value);
  }

  function handleSelect(index: number) {
    setInput("");
    setTableOpen(false);
    typerDispatch({ type: "select", index });
    inputRef.current?.focus({ preventScroll: true });
  }

  const rows = state.order.map((entry, index) => ({ entry, index }));
  const columns = columnsForOrder(rows, columnCount);

  return (
    <main className="screen typer-screen"
      style={keyboardInset > 0 ? { paddingBottom: keyboardInset } : undefined}
    >
      {showGameControls ? (
        <>
          <div className="typer-hud">
            <div className="typer-stat">
              <span>Score</span>
              <strong>
                {score}/{total}
              </strong>
            </div>
            <button
              type="button"
              className="typer-icon-btn tactile"
              aria-label={isPaused ? "Resume" : "Pause"}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (isPaused) setTableOpen(false);
                typerDispatch({ type: isPaused ? "resume" : "pause" });
              }}
            >
              {isPaused ? (
                <Play size={18} aria-hidden="true" />
              ) : (
                <Pause size={18} aria-hidden="true" />
              )}
            </button>
            <div className="typer-stat">
              <span>Time</span>
              <strong>{formatClock(state.secondsLeft)}</strong>
            </div>
            <button
              type="button"
              className={keyboardCompact ? "typer-icon-btn tactile" : "typer-give-up"}
              aria-label={keyboardCompact ? "Give Up" : undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setInput("");
                typerDispatch({ type: "giveUp" });
              }}
            >
              {keyboardCompact ? <Flag size={18} aria-hidden="true" /> : "Give Up"}
            </button>
            <button
              type="button"
              className="typer-table-btn tactile"
              aria-expanded={tableOpen}
              onClick={() => setTableOpen(true)}
            >
              <Grid3x3 size={16} aria-hidden="true" />
              Table
            </button>
          </div>

          <section
            className={`typer-stage${isKanjiDeck ? " typer-stage--kanji" : ""}`}
            aria-live="polite"
          >
            {isPaused && <p className="typer-stage__paused">Paused</p>}
            <span className="typer-stage__glyph font-kana" lang="ja">
              {currentEntry?.glyph ?? "・"}
            </span>
            <span className="typer-stage__hint">
              {currentEntry?.hint ?? `${glyphLabel} · type the romaji`}
            </span>
          </section>

          <div className="typer-inputbar">
            <button
              type="button"
              className="typer-nav-btn tactile"
              aria-label="Previous unanswered"
              disabled={!isPlaying}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => typerDispatch({ type: "previous" })}
            >
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
            <input
              id="typer-romaji-input"
              ref={inputRef}
              className="typer-input"
              value={input}
              onChange={(event) => handleInputChange(event.target.value)}
              disabled={!isPlaying}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              inputMode="text"
              placeholder="type romaji"
              aria-label={`Romaji for ${currentEntry?.glyph ?? "current character"}`}
            />
            <button
              type="button"
              className="typer-nav-btn tactile"
              aria-label="Next unanswered"
              disabled={!isPlaying}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => typerDispatch({ type: "next" })}
            >
              <ChevronRight size={22} aria-hidden="true" />
            </button>
          </div>
        </>
      ) : (
        <div className="typer-idle">
          <div className="typer-idle__actions">
            <button
              type="button"
              className="btn-primary tactile typer-play"
              disabled={poolEmpty}
              onClick={startGame}
            >
              PLAY QUIZ
            </button>
            <button
              type="button"
              className="btn-secondary tactile typer-learn-btn"
              onClick={() => setTableOpen(true)}
            >
              <Grid3x3 size={18} aria-hidden="true" />
              Character table
            </button>
          </div>
          {poolEmpty && <p className="typer-empty">No entries available for this deck.</p>}
          <div className="typer-idle__stats">
            <div className="typer-stat typer-stat--big">
              <span>Score</span>
              <strong>
                {score}/{total}
              </strong>
            </div>
            <div className="typer-stat typer-stat--big">
              <span>Timer</span>
              <strong>{formatClock(state.secondsLeft)}</strong>
            </div>
          </div>
        </div>
      )}

      {showGameControls && total > 0 && (
        <div
          className="typer-progress"
          role="progressbar"
          aria-valuenow={score}
          aria-valuemax={total}
          aria-label="Progress"
        >
          <div className="typer-progress__fill" style={{ width: `${(score / total) * 100}%` }} />
        </div>
      )}

      {state.status === "ended" && (
        <div className="typer-end-banner" role="status">
          {state.endReason === "completed" && <PartyPopper size={20} aria-hidden="true" />}
          <strong>{endReasonLabel(state.endReason)}</strong>
          <span>
            {score}/{total}
          </span>
          <span>
            Time used {formatClock(timeUsedSeconds(state.secondsLeft, state.totalSeconds))}
          </span>
          <button
            type="button"
            className="btn-secondary tactile typer-restart"
            onClick={() => setTableOpen(true)}
          >
            <Grid3x3 size={16} aria-hidden="true" /> Review
          </button>
          <button
            type="button"
            className="btn-secondary tactile typer-restart"
            disabled={poolEmpty}
            onClick={startGame}
          >
            <RotateCcw size={16} aria-hidden="true" /> Play again
          </button>
        </div>
      )}

      {state.status === "ended" && state.endReason === "completed" && <Confetti />}

      <DialogPrimitive.Root open={tableOpen} onOpenChange={setTableOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Backdrop className="typer-dialog__backdrop" />
          <DialogPrimitive.Popup className="typer-dialog" aria-modal="true">
            <div className="typer-dialog__head">
              <div className="typer-dialog__heading">
                <DialogPrimitive.Title className="typer-dialog__title">
                  {glyphLabel} table
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="typer-dialog__desc">
                  {isPlaying
                    ? "Tap a row to jump to that character."
                    : "Reference chart for this deck."}
                </DialogPrimitive.Description>
              </div>
              <DialogPrimitive.Close
                className="icon-button"
                aria-label="Close character table"
              >
                <X size={18} aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>
            <div className="typer-table-wrap" ref={gridRef}>
              <div className="typer-table" role="group" aria-label={`${glyphLabel} answer grid`}>
                {columns.map((column, columnIndex) => (
                  <section
                    className="typer-column"
                    key={columnIndex}
                    aria-label={`Column ${columnIndex + 1}`}
                  >
                    <div className="typer-column__header">
                      <span>{glyphLabel}</span>
                      <span>Romaji</span>
                    </div>
                    {column.map(({ entry, index }) => {
                      const answered = Boolean(state.answers[entry.id]);
                      const revealed =
                        !answered && (state.status === "ended" || state.status === "idle");
                      const selectable = state.status === "playing" && !answered;
                      const answerText = answered
                        ? (state.answers[entry.id] ?? "")
                        : revealed
                          ? entry.canonical
                          : "";
                      const className = [
                        "typer-row",
                        selectable && "is-selectable",
                        entry.id === highlightId && "is-current",
                        answered && "is-answered",
                        revealed && "is-revealed",
                      ]
                        .filter(Boolean)
                        .join(" ");
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          data-row-index={index}
                          className={className}
                          aria-disabled={!selectable}
                          aria-label={`${entry.glyph}: ${answerText || "unanswered"}`}
                          tabIndex={selectable ? 0 : -1}
                          onMouseDown={(event) => {
                            if (selectable) event.preventDefault();
                          }}
                          onClick={() => {
                            if (selectable) handleSelect(index);
                          }}
                        >
                          <span className="typer-kana font-kana" lang="ja">
                            {entry.glyph}
                            {entry.hint ? <span className="typer-hint">{entry.hint}</span> : null}
                          </span>
                          <span className="typer-answer">
                            {answered && <Check size={12} aria-hidden="true" />}
                            {answerText}
                          </span>
                        </button>
                      );
                    })}
                  </section>
                ))}
              </div>
            </div>
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </main>
  );
}
