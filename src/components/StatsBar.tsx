"use client";

import { formatElapsed } from "../game/logic";
import type { GameState, TimerOption } from "../types";

interface StatsBarProps {
  state: GameState;
}

function timerText(state: GameState): string {
  if (!state.settings) return "0:00";
  if (state.settings.timer === "practice") return formatElapsed(state.elapsedMs);
  return formatElapsed(state.remainingMs ?? 0);
}

function timerLabel(timer: TimerOption): string {
  return timer === "practice" ? "Elapsed" : "Time left";
}

export function StatsBar({ state }: StatsBarProps) {
  const remaining = state.sequence.length - state.correct;
  return (
    <div className="stats-bar">
      <div className="stat"><span>Remaining</span><strong>{remaining}</strong></div>
      <div className="stat stat-correct"><span>Correct</span><strong>{state.correct}</strong></div>
      <div className="stat stat-wrong"><span>Wrong</span><strong>{state.wrong}</strong></div>
      <div className="stat stat-timer"><span>{state.settings ? timerLabel(state.settings.timer) : "Time"}</span><strong>{timerText(state)}</strong></div>
      <div className="sr-only" aria-live="polite">
        {remaining} remaining, {state.correct} correct, {state.wrong} wrong.
      </div>
    </div>
  );
}
