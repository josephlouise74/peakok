"use client";

import { useState } from "react";
import { History, ListChecks, Trophy, Users, UserRound } from "lucide-react";
import type { AppAction, AppState, SaveData } from "../types";
import { computeStats, computeStreak, loadHistory, type GameSessionRecord } from "../game/history";
import { MODE_LABELS } from "./historyFormat";
import { formatMs } from "../game/logic";

interface ProgressScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  save: SaveData;
}

export function ProgressScreen({ dispatch }: ProgressScreenProps) {
  const [sessions] = useState<GameSessionRecord[]>(() => loadHistory());
  const stats = computeStats(sessions);
  const streak = computeStreak(sessions);
  const accuracy =
    stats.objectiveAccuracy !== null ? Math.round(stats.objectiveAccuracy * 100) : null;

  const byMode = new Map<string, { sessions: number; answered: number; correct: number }>();
  for (const session of sessions) {
    const entry = byMode.get(session.gameMode) ?? { sessions: 0, answered: 0, correct: 0 };
    entry.sessions += 1;
    entry.answered += session.answeredCount;
    entry.correct += session.correctCount;
    byMode.set(session.gameMode, entry);
  }

  return (
    <main className="screen progress-screen">
      <section className="lobby-hero">
        <p className="eyebrow">Your progress</p>
        <h1>Keep going</h1>
        <p className="lede">
          {stats.sessions === 0
            ? "Play a round and your history will show up here."
            : `${stats.sessions} session${stats.sessions === 1 ? "" : "s"} recorded on this device.`}
        </p>
      </section>

      {stats.sessions > 0 && (
        <div className="summary__stats">
          <div className="summary__stat">
            <span>Sessions</span>
            <strong>{stats.sessions}</strong>
          </div>
          <div className="summary__stat">
            <span>Day streak</span>
            <strong>{streak}d</strong>
          </div>
          <div className="summary__stat">
            <span>Accuracy</span>
            <strong>{accuracy !== null ? `${accuracy}%` : "—"}</strong>
          </div>
          <div className="summary__stat">
            <span>Time practiced</span>
            <strong>{formatMs(stats.totalDurationMs)}</strong>
          </div>
        </div>
      )}

      {byMode.size > 0 && (
        <section className="progress-modes" aria-label="By game mode">
          <h2 className="progress-section__title">By mode</h2>
          <ul className="progress-modes__list">
            {[...byMode.entries()].map(([mode, entry]) => {
              const acc =
                entry.answered > 0 ? Math.round((entry.correct / entry.answered) * 100) : null;
              return (
                <li key={mode} className="progress-modes__row">
                  <span className="progress-modes__name">
                    {MODE_LABELS[mode as GameSessionRecord["gameMode"]]}
                  </span>
                  <span className="progress-modes__meta">
                    {entry.sessions} session{entry.sessions === 1 ? "" : "s"}
                    {acc !== null ? ` · ${acc}%` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="progress-modes" aria-label="Multiplayer">
        <h2 className="progress-section__title">Multiplayer</h2>
        <nav className="progress-links" aria-label="Multiplayer progress">
          <button
            type="button"
            className="deck-card progress-link"
            onClick={() => dispatch({ type: "navigate", screen: "mpStats" })}
          >
            <Trophy size={20} aria-hidden="true" />
            <span className="deck-card__name">Multiplayer progress</span>
            <span className="deck-card__meta">Stats and accuracy across your matches</span>
          </button>
          <button
            type="button"
            className="deck-card progress-link"
            onClick={() => dispatch({ type: "navigate", screen: "mpMistakes" })}
          >
            <ListChecks size={20} aria-hidden="true" />
            <span className="deck-card__name">MP mistakes to practice</span>
            <span className="deck-card__meta">Missed questions, ready to review</span>
          </button>
          <button
            type="button"
            className="deck-card progress-link"
            onClick={() => dispatch({ type: "navigate", screen: "mpHistory" })}
          >
            <Users size={20} aria-hidden="true" />
            <span className="deck-card__name">MP match history</span>
            <span className="deck-card__meta">Rooms, matches, and question reviews</span>
          </button>
        </nav>
      </section>

      <nav className="progress-links" aria-label="Learning tools">
        <button
          type="button"
          className="deck-card progress-link"
          onClick={() => dispatch({ type: "navigate", screen: "history" })}
        >
          <History size={20} aria-hidden="true" />
          <span className="deck-card__name">Session history</span>
          <span className="deck-card__meta">Review every round you played</span>
        </button>
        <button
          type="button"
          className="deck-card progress-link"
          onClick={() => dispatch({ type: "navigate", screen: "mistakes" })}
        >
          <ListChecks size={20} aria-hidden="true" />
          <span className="deck-card__name">Mistakes to review</span>
          <span className="deck-card__meta">Items you missed, grouped by deck</span>
        </button>
        <button
          type="button"
          className="deck-card progress-link"
          onClick={() => dispatch({ type: "navigate", screen: "account" })}
        >
          <UserRound size={20} aria-hidden="true" />
          <span className="deck-card__name">My Profile</span>
          <span className="deck-card__meta">Identity, sync, and sign-in options</span>
        </button>
      </nav>

      <p className="lobby-hint">History is stored locally and synced when you sign in.</p>
    </main>
  );
}
