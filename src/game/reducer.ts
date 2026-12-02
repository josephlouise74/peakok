import { entryKey } from "../data/kana";
import { buildResult, isComplete, nextUnansweredIndex, shuffle, TIMER_MS } from "./logic";
import type { GameAction, GameState, TimerOption } from "../types";

function initialState(): GameState {
  return {
    phase: "ready",
    settings: null,
    sequence: [],
    answered: {},
    wrongAttempts: {},
    currentIndex: 0,
    correct: 0,
    wrong: 0,
    startedAt: null,
    elapsedMs: 0,
    remainingMs: null,
    finishReason: null,
    pendingFinish: false,
  };
}

function timerDuration(timer: TimerOption): number | null {
  return timer === "practice" ? null : TIMER_MS[timer];
}

function finishState(state: GameState, now: number, reason: "gaveUp" | "timedOut"): GameState {
  if (!state.settings || state.startedAt === null) return state;
  const elapsedMs = now - state.startedAt;
  return {
    ...state,
    phase: "finished",
    elapsedMs,
    remainingMs: state.remainingMs === null ? null : Math.max(0, state.remainingMs),
    finishReason: reason,
  };
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case "start": {
      const random = action.randomIndex ?? Math.random;
      const sequence = action.settings.order === "random" ? shuffle(action.entries, random) : [...action.entries];
      const startIndex = action.settings.order === "random"
        ? Math.floor(random() * sequence.length)
        : 0;
      return {
        ...initialState(),
        phase: "playing",
        settings: action.settings,
        sequence,
        currentIndex: Math.min(startIndex, Math.max(sequence.length - 1, 0)),
        startedAt: Date.now(),
        remainingMs: timerDuration(action.settings.timer),
      };
    }
    case "select":
      if (state.phase !== "playing" || action.index < 0 || action.index >= state.sequence.length) return state;
      return { ...state, currentIndex: action.index };
    case "answer": {
      if (state.phase !== "playing" || !state.settings || state.startedAt === null) return state;
      const entry = state.sequence[state.currentIndex];
      if (!entry) return state;
      const key = entryKey(entry);
      if (key !== action.entryId || state.answered[key]) return state;
      const answered = { ...state.answered, [key]: true };
      const correct = state.correct + 1;
      const nextIndex = nextUnansweredIndex(state.sequence, answered, state.currentIndex);
      const complete = isComplete(state.sequence, answered);
      return {
        ...state,
        answered,
        correct,
        currentIndex: nextIndex ?? state.currentIndex,
        elapsedMs: Date.now() - state.startedAt,
        remainingMs: state.remainingMs === null ? null : Math.max(0, state.remainingMs),
        pendingFinish: complete,
      };
    }
    case "wrong": {
      if (state.phase !== "playing") return state;
      const prompt = state.sequence[state.currentIndex];
      if (!prompt) return state;
      const promptKey = entryKey(prompt);
      if (promptKey === action.entryId || state.answered[promptKey]) return state;
      const currentWrong = state.wrongAttempts[promptKey] ?? [];
      if (currentWrong.includes(action.entryId)) return state;
      return {
        ...state,
        wrong: state.wrong + 1,
        wrongAttempts: {
          ...state.wrongAttempts,
          [promptKey]: [...currentWrong, action.entryId],
        },
      };
    }
    case "tick": {
      if (state.phase !== "playing" || state.startedAt === null) return state;
      const elapsedMs = action.now - state.startedAt;
      if (state.settings?.timer === "practice" || state.remainingMs === null) {
        return { ...state, elapsedMs };
      }
      const remainingMs = Math.max(0, (timerDuration(state.settings?.timer ?? "practice") ?? 0) - elapsedMs);
      if (remainingMs <= 0) return finishState({ ...state, elapsedMs }, action.now, "timedOut");
      return { ...state, elapsedMs, remainingMs };
    }
    case "giveUp":
      if (state.phase !== "playing") return state;
      return finishState(state, action.now, "gaveUp");
    case "finish": {
      if (state.phase !== "playing" || !state.pendingFinish || state.startedAt === null) return state;
      return {
        ...state,
        phase: "finished",
        elapsedMs: Date.now() - state.startedAt,
        finishReason: "completed",
      };
    }
    case "reset":
      return initialState();
    default:
      return state;
  }
}

export function initialGameState(): GameState {
  return initialState();
}

export function getResult(state: GameState) {
  if (!state.settings || state.startedAt === null) return null;
  return buildResult(
    state.sequence,
    state.answered,
    state.correct,
    state.elapsedMs,
    state.finishReason ?? "completed",
  );
}
