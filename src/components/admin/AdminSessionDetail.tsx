"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowLeft } from "lucide-react";
import type { AppAction, AppState } from "../../types";
import {
  adminSessionDetail,
  type AdminFeedbackRow,
  type AdminSessionRow,
} from "../../game/adminApi";
import {
  deckLabelFor,
  endReasonLabel,
  formatDateTimeFull,
  formatDuration,
  formatTimeOnly,
  modeLabel,
  statusLabel,
} from "../adminFormat";

interface AdminSessionDetailProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  client: SupabaseClient;
}

const KIND_LABELS: Record<string, string> = {
  incorrect_answer: "Incorrect answer",
  timeout: "Timeout",
  self_grade_again: "Self-grade Again",
};

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function AdminSessionDetail({ state, dispatch, client }: AdminSessionDetailProps) {
  const userId = state.adminUserId;
  const sessionId = state.adminSessionId;
  const [session, setSession] = useState<AdminSessionRow | null>(null);
  const [feedback, setFeedback] = useState<AdminFeedbackRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId || !sessionId) return;
    let alive = true;
    adminSessionDetail(client, userId, sessionId).then((res) => {
      if (!alive) return;
      if (res.error || !res.data) {
        setError(res.error ?? "Failed to load session.");
      } else {
        setSession(res.data.session);
        setFeedback(res.data.feedback);
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [client, userId, sessionId]);

  const backScreen = state.adminUserId ? "adminUser" : "admin";

  if (!userId || !sessionId) {
    return (
      <main className="screen admin-screen">
        <p className="admin-muted">No session selected.</p>
      </main>
    );
  }

  const result = asRecord(session?.result);
  const config = asRecord(session?.config);
  const endReason = asString(result.endReason);

  return (
    <main className="screen admin-screen">
      <button
        type="button"
        className="btn-secondary tactile admin-back"
        onClick={() => dispatch({ type: "navigate", screen: backScreen })}
      >
        <ArrowLeft size={16} aria-hidden="true" />{" "}
        {backScreen === "adminUser" ? "Back to user" : "Back to admin"}
      </button>

      <section className="lobby-hero">
        <p className="eyebrow">Session detail</p>
        <h1>{session ? modeLabel(session.game_mode) : "Session"}</h1>
        <p className="lede">
          {session ? `${deckLabelFor(session)} · ${statusLabel(session.status)}` : "Loading…"}
        </p>
      </section>

      {loading && <p className="admin-muted">Loading session…</p>}
      {error && (
        <p className="account-error" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && session && (
        <>
          <section className="admin-card" aria-label="Session overview">
            <h2 className="progress-section__title">Overview</h2>
            <dl className="admin-details">
              <div>
                <dt>Session ID</dt>
                <dd className="admin-mono">{session.id}</dd>
              </div>
              <div>
                <dt>Client session ID</dt>
                <dd className="admin-mono">{session.client_session_id}</dd>
              </div>
              <div>
                <dt>User ID</dt>
                <dd className="admin-mono">{session.user_id ?? userId}</dd>
              </div>
              <div>
                <dt>Game mode</dt>
                <dd>{modeLabel(session.game_mode)}</dd>
              </div>
              <div>
                <dt>Deck</dt>
                <dd>{deckLabelFor(session)}</dd>
              </div>
              <div>
                <dt>Variant</dt>
                <dd>{session.variant}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{statusLabel(session.status)}</dd>
              </div>
              <div>
                <dt>End reason</dt>
                <dd>{endReasonLabel(endReason)}</dd>
              </div>
              <div>
                <dt>Started</dt>
                <dd>{formatDateTimeFull(session.started_at)}</dd>
              </div>
              <div>
                <dt>Ended</dt>
                <dd>
                  {session.ended_at
                    ? `${formatDateTimeFull(session.ended_at)} (${formatTimeOnly(session.ended_at)})`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>{formatDuration(session.duration_ms)}</dd>
              </div>
              <div>
                <dt>Recorded at</dt>
                <dd>{formatDateTimeFull(session.created_at)}</dd>
              </div>
              <div>
                <dt>App version</dt>
                <dd>{session.app_version ?? "—"}</dd>
              </div>
            </dl>
          </section>

          <section className="admin-card" aria-label="Results">
            <h2 className="progress-section__title">Results</h2>
            <div className="summary__stats">
              <div className="summary__stat">
                <span>Score</span>
                <strong>
                  {session.score !== null ? Math.round(session.score).toLocaleString() : "—"}
                </strong>
              </div>
              <div className="summary__stat">
                <span>Correct / answered</span>
                <strong>
                  {session.correct_count}/{session.answered_count}
                </strong>
              </div>
              <div className="summary__stat">
                <span>Best combo</span>
                <strong>{session.best_combo ?? "—"}</strong>
              </div>
              <div className="summary__stat">
                <span>Questions</span>
                <strong>
                  {session.answered_count}/{session.questions_total ?? "?"}
                </strong>
              </div>
              {session.lives_remaining !== null && (
                <div className="summary__stat">
                  <span>Lives left</span>
                  <strong>{session.lives_remaining}</strong>
                </div>
              )}
            </div>
          </section>

          <SessionConfigSection config={config} result={result} />

          <section className="admin-card" aria-label="Item feedback">
            <h2 className="progress-section__title">Item feedback ({feedback.length})</h2>
            {feedback.length === 0 ? (
              <p className="admin-muted">No negative feedback recorded for this session.</p>
            ) : (
              <ul className="admin-list">
                {feedback.map((fb) => (
                  <li key={fb.id} className="admin-feedback-row">
                    <div className="admin-feedback-row__head">
                      <span className={`admin-badge admin-badge--${fb.feedback_kind}`}>
                        {KIND_LABELS[fb.feedback_kind] ?? fb.feedback_kind}
                      </span>
                      <span className="admin-row__title">
                        {fb.item_label}{" "}
                        <span className="admin-sub">
                          #{fb.question_index + 1} · {formatTimeOnly(fb.occurred_at)}
                        </span>
                      </span>
                    </div>
                    <div className="admin-feedback-row__meta">
                      {fb.question_kind ? `${fb.question_kind} · ` : ""}
                      {fb.chosen !== null ? `chose “${fb.chosen}” · ` : ""}
                      {fb.correct_answer !== null ? `answer “${fb.correct_answer}”` : ""}
                      {fb.response_ms !== null
                        ? ` · ${formatDuration(fb.response_ms)} to answer`
                        : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function SessionConfigSection({
  config,
  result,
}: {
  config: Record<string, unknown>;
  result: Record<string, unknown>;
}) {
  const entries: [string, string][] = [];
  const push = (label: string, value: unknown) => {
    if (value === null || value === undefined || value === "") return;
    entries.push([label, typeof value === "object" ? JSON.stringify(value) : String(value)]);
  };

  push("Origin", config.origin);
  push("Question kind", config.questionKind);
  push("Choice count", config.choiceCount);
  push("Include dakuten", config.includeDakuten);
  push("Challenge", config.challenge);
  push("Listen kind", config.listenKind);
  push("Selected pack", config.selectedPack);
  push("Pack size", config.packSize);

  const flashcard = asRecord(config.flashcardConfig);
  if (Object.keys(flashcard).length > 0) {
    push("Flashcard deck", flashcard.deckId);
    push("Pool filter", flashcard.poolFilter);
    push("Challenge mode", flashcard.challengeMode);
    push("Session size", flashcard.sessionSize);
    push("Auto speak", flashcard.autoSpeak);
  }
  const survival = asRecord(config.survivalPrefs);
  if (Object.keys(survival).length > 0) {
    push("Survival pool", survival.pool);
    push("Survival lives", survival.lives);
    push("Survival timer", survival.timer);
  }
  const pool = asRecord(config.pool ?? result.pool);
  if (Object.keys(pool).length > 0) {
    push("Pool kind", pool.kind);
    push("Pool size", pool.count);
    push("Pack index", pool.packIndex);
  }

  if (entries.length === 0) return null;

  return (
    <section className="admin-card" aria-label="Game configuration">
      <h2 className="progress-section__title">Configuration</h2>
      <dl className="admin-details">
        {entries.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
