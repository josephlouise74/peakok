"use client";

import { useState } from "react";
import { Volume2 } from "lucide-react";
import type { AppAction, AppState } from "../types";
import { loadHistory, type GameSessionRecord } from "../game/history";
import {
  accuracyPercent,
  deckLabel,
  END_REASON_LABELS,
  formatDateTime,
  MODE_LABELS,
  sessionDuration,
  statusLabel,
} from "./historyFormat";
import { speakJapanese } from "../game/speech";
import { formatMs } from "../game/logic";

interface SessionDetailScreenProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
}

const KIND_LABELS: Record<string, string> = {
  incorrect_answer: "Wrong answer",
  timeout: "Timed out",
  self_grade_again: "Graded “Again”",
};

function speakForFeedback(
  itemLabel: string,
  snapshot: { speak?: string; revealKana?: string },
): void {
  speakJapanese(snapshot.speak ?? snapshot.revealKana ?? itemLabel);
}

export function SessionDetailScreen({ state, dispatch }: SessionDetailScreenProps) {
  const [sessions] = useState<GameSessionRecord[]>(() => loadHistory());
  const session = sessions.find((s) => s.sessionId === state.historySessionId) ?? null;

  if (!session) {
    return (
      <main className="screen">
        <section className="lobby-hero">
          <h1>Session not found</h1>
          <p className="lede">This session may have been trimmed from local history.</p>
        </section>
        <button
          type="button"
          className="btn-secondary tactile"
          onClick={() => dispatch({ type: "navigate", screen: "history" })}
        >
          Back to history
        </button>
      </main>
    );
  }

  const accuracy = accuracyPercent(session);
  const result = session.result;

  return (
    <main className="screen session-screen">
      <section className="lobby-hero">
        <p className="eyebrow">{MODE_LABELS[session.gameMode]}</p>
        <h1>{deckLabel(session)}</h1>
        <p className="lede">
          {formatDateTime(session.startedAt)} · {sessionDuration(session)} ·{" "}
          {statusLabel(session.status)}
          {session.endReason ? ` · ${END_REASON_LABELS[session.endReason]}` : ""}
        </p>
      </section>

      <div className="summary__stats">
        {session.score !== null && (
          <div className="summary__stat">
            <span>Score</span>
            <strong>{session.score.toLocaleString()}</strong>
          </div>
        )}
        <div className="summary__stat">
          <span>Answered</span>
          <strong>{session.answeredCount}</strong>
        </div>
        <div className="summary__stat">
          <span>Correct</span>
          <strong>{session.correctCount}</strong>
        </div>
        {accuracy !== null && (
          <div className="summary__stat">
            <span>Accuracy</span>
            <strong>{accuracy}%</strong>
          </div>
        )}
        {session.bestCombo !== null && (
          <div className="summary__stat">
            <span>Best combo</span>
            <strong>×{session.bestCombo}</strong>
          </div>
        )}
        {session.livesRemaining !== null && (
          <div className="summary__stat">
            <span>Lives left</span>
            <strong>{session.livesRemaining}</strong>
          </div>
        )}
      </div>

      {result.kind === "multiplayer" && (
        <section className="session-block" aria-label="Multiplayer result">
          <h2 className="progress-section__title">Multiplayer</h2>
          <p>
            {result.rank !== null
              ? `Finished #${result.rank} in the room.`
              : "Multiplayer match — rank unavailable."}
          </p>
        </section>
      )}

      {result.kind === "typeRomaji" && (
        <section className="session-block" aria-label="Typing result">
          <h2 className="progress-section__title">Typing</h2>
          <p>
            {result.answeredIds.length}/{result.answeredIds.length + result.unanswered.length}{" "}
            characters typed in {result.timeUsedSeconds}s of {result.totalSeconds}s.
          </p>
          {result.unanswered.length > 0 && (
            <ul className="missed__list">
              {result.unanswered.map((entry) => (
                <li key={entry.id}>
                  <span className="missed__item font-kana">{entry.glyph}</span>
                  <span className="missed__answer">→ {entry.canonical}</span>
                  <button
                    type="button"
                    className="icon-button icon-button--small"
                    aria-label={`Hear ${entry.glyph}`}
                    onClick={() => speakJapanese(entry.glyph)}
                  >
                    <Volume2 size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {session.feedback.length > 0 && (
        <section className="missed" aria-label="Missed items">
          <h2>Missed ({session.feedback.length})</h2>
          <ul className="missed__list">
            {session.feedback.map((fb) => (
              <li key={fb.id}>
                <span className="missed__item font-kana">{fb.itemLabel}</span>
                <span className="missed__answer">
                  {fb.chosen ? `you: ${fb.chosen}` : (KIND_LABELS[fb.kind] ?? fb.kind)}
                  {fb.correctAnswer ? ` → ${fb.correctAnswer}` : ""}
                </span>
                <button
                  type="button"
                  className="icon-button icon-button--small"
                  aria-label={`Hear ${fb.itemLabel}`}
                  onClick={() => speakForFeedback(fb.itemLabel, fb.snapshot)}
                >
                  <Volume2 size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="summary__keys">
        {session.durationMs !== null ? formatMs(session.durationMs) : ""} total · Esc for history
      </p>
    </main>
  );
}
