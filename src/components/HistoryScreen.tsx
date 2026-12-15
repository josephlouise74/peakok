"use client";

import { useState } from "react";
import { ChevronRight, Swords } from "lucide-react";
import type { AppAction, AppState } from "../types";
import { loadHistory, type GameSessionRecord } from "../game/history";
import {
  accuracyPercent,
  deckLabel,
  formatDateTime,
  groupSessionsByDay,
  MODE_LABELS,
  sessionDuration,
  statusLabel,
} from "./historyFormat";

interface HistoryScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
}

export function HistoryScreen({ dispatch }: HistoryScreenProps) {
  const [sessions] = useState<GameSessionRecord[]>(() => loadHistory());
  const groups = groupSessionsByDay(sessions);

  return (
    <main className="screen history-screen">
      <section className="lobby-hero">
        <p className="eyebrow">Session history</p>
        <h1>Your rounds</h1>
        <p className="lede">
          {sessions.length === 0
            ? "No sessions yet — finish a round to see it here."
            : `${sessions.length} session${sessions.length === 1 ? "" : "s"} on this device.`}
        </p>
      </section>

      <button
        type="button"
        className="history-mp-card tactile"
        onClick={() => dispatch({ type: "navigate", screen: "mpHistory" })}
      >
        <span className="history-mp-card__icon" aria-hidden="true">
          <Swords size={20} />
        </span>
        <span className="history-mp-card__main">
          <span className="history-mp-card__title">Multiplayer matches</span>
          <span className="history-mp-card__meta">
            Room archives, past matches, and question reviews.
          </span>
        </span>
        <ChevronRight size={18} aria-hidden="true" className="history-row__chevron" />
      </button>

      {groups.map((group) => (
        <section key={group.day} className="history-day" aria-label={group.day}>
          <h2 className="progress-section__title">{group.day}</h2>
          <ul className="history-list">
            {group.sessions.map((session) => {
              const accuracy = accuracyPercent(session);
              return (
                <li key={session.sessionId}>
                  <button
                    type="button"
                    className="history-row"
                    onClick={() => dispatch({ type: "openSession", sessionId: session.sessionId })}
                  >
                    <span className="history-row__main">
                      <span className="history-row__title">
                        {MODE_LABELS[session.gameMode]} · {deckLabel(session)}
                      </span>
                      <span className="history-row__meta">
                        {formatDateTime(session.startedAt)} · {sessionDuration(session)} ·{" "}
                        {statusLabel(session.status)}
                        {session.endReason ? ` · ${endReasonShort(session.endReason)}` : ""}
                      </span>
                    </span>
                    <span className="history-row__stats">
                      {session.gameMode === "typeRomaji" ? (
                        <span>
                          {session.answeredCount}/{session.questionsTotal ?? "?"}
                        </span>
                      ) : (
                        <>
                          <span>
                            {session.correctCount}/{session.answeredCount}
                          </span>
                          {accuracy !== null && <span>{accuracy}%</span>}
                        </>
                      )}
                      {session.score !== null && session.score > 0 && (
                        <span>{session.score.toLocaleString()} pts</span>
                      )}
                    </span>
                    <ChevronRight size={18} aria-hidden="true" className="history-row__chevron" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </main>
  );
}

function endReasonShort(reason: string): string {
  switch (reason) {
    case "completed":
      return "done";
    case "target_reached":
      return "target";
    case "out_of_lives":
      return "out of hearts";
    case "pool_exhausted":
      return "pool done";
    case "timed_out":
      return "time up";
    case "gave_up":
      return "gave up";
    case "explicit_exit":
      return "exited";
    default:
      return reason;
  }
}
