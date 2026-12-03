"use client";

import { useEffect, useReducer } from "react";
import { QuizScreen } from "../../src/components/QuizScreen";
import { initialQuizState, quizReducer } from "../../src/game/reducer";

export function GameApp() {
  const [state, dispatch] = useReducer(quizReducer, undefined, initialQuizState);

  useEffect(() => {
    if (state.status !== "playing") return;
    const interval = window.setInterval(() => dispatch({ type: "tick" }), 1000);
    return () => window.clearInterval(interval);
  }, [state.status]);

  return <QuizScreen state={state} dispatch={dispatch} />;
}
