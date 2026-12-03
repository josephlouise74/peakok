import { HIRAGANA_ENTRIES } from "../data/kana";
import {
  createSeededRandom,
  isAcceptedAnswer,
  nextUnansweredIndex,
  QUIZ_SECONDS,
  shuffle,
} from "./logic";
import type { QuizAction, QuizState } from "../types";

const INITIAL_ORDER_SEED = 0x9e3779b9;

function freshState(status: QuizState["status"], random: () => number): QuizState {
  return {
    status,
    order: shuffle(HIRAGANA_ENTRIES, random),
    answers: {},
    currentIndex: 0,
    secondsLeft: QUIZ_SECONDS,
    endReason: null,
  };
}

function initialState(): QuizState {
  return freshState("idle", createSeededRandom(INITIAL_ORDER_SEED));
}

function endState(state: QuizState, endReason: QuizState["endReason"]): QuizState {
  return { ...state, status: "ended", endReason };
}

export function quizReducer(state: QuizState, action: QuizAction): QuizState {
  switch (action.type) {
    case "start":
      return freshState("playing", action.random ?? Math.random);
    case "answer": {
      if (state.status !== "playing") return state;
      const entry = state.order[state.currentIndex];
      if (!entry || state.answers[entry.id] || !isAcceptedAnswer(entry, action.value)) return state;
      const answers = { ...state.answers, [entry.id]: entry.romaji };
      const nextIndex = nextUnansweredIndex(state.order, answers, state.currentIndex, 1);
      if (nextIndex === null) return { ...state, answers, status: "ended", endReason: "completed" };
      return { ...state, answers, currentIndex: nextIndex };
    }
    case "select": {
      if (state.status !== "playing" || action.index < 0 || action.index >= state.order.length) return state;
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
      return state.status === "playing" || state.status === "paused" ? endState(state, "gaveUp") : state;
    case "tick": {
      if (state.status !== "playing") return state;
      const secondsLeft = Math.max(0, state.secondsLeft - 1);
      if (secondsLeft <= 0) return { ...state, secondsLeft: 0, status: "ended", endReason: "timedOut" };
      return { ...state, secondsLeft };
    }
    default:
      return state;
  }
}

export function initialQuizState(): QuizState {
  return initialState();
}
