"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowLeft } from "lucide-react";
import type { AppAction, AppState } from "../../types";
import {
  adminUserOverview,
  type AdminUserAuthInfo,
  type AdminUserOverview as UserOverviewData,
} from "../../game/adminApi";
import { formatDateOnly, formatDateTimeFull, formatDuration, modeLabel } from "../adminFormat";
import { AdminUserProgress } from "./AdminUserProgress";
import { AdminUserHistory } from "./AdminUserHistory";
import { AdminUserFeedback } from "./AdminUserFeedback";

interface AdminUserProfileProps {
  state: AppState;
  dispatch: (action: AppAction) => void;
  client: SupabaseClient;
}

type Tab = "overview" | "progress" | "history" | "feedback";

const TABS: { value: Tab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "progress", label: "Learning progress" },
  { value: "history", label: "Game history" },
  { value: "feedback", label: "Mistakes & feedback" },
];

export function AdminUserProfile({ state, dispatch, client }: AdminUserProfileProps) {
  const userId = state.adminUserId;
  const [tab, setTab] = useState<Tab>("overview");
  const [data, setData] = useState<UserOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    adminUserOverview(client, userId).then((res) => {
      if (!alive) return;
      if (res.error || !res.data) {
        setError(res.error ?? "Failed to load user.");
      } else {
        setData(res.data);
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [client, userId]);

  if (!userId) {
    return (
      <main className="screen admin-screen">
        <p className="admin-muted">No user selected.</p>
      </main>
    );
  }

  const user: AdminUserAuthInfo | null = data?.user ?? null;
  const totalSessions = data?.modeStats.reduce((sum, m) => sum + m.session_count, 0) ?? 0;
  const totalDuration = data?.modeStats.reduce((sum, m) => sum + m.total_duration_ms, 0) ?? 0;
  const lastActivity = data?.modeStats.reduce<string | null>(
    (latest, m) =>
      m.last_session_at && (!latest || m.last_session_at > latest) ? m.last_session_at : latest,
    null,
  );

  return (
    <main className="screen admin-screen">
      <button
        type="button"
        className="btn-secondary tactile admin-back"
        onClick={() => dispatch({ type: "navigate", screen: "admin" })}
      >
        <ArrowLeft size={16} aria-hidden="true" /> Back to users
      </button>

      <section className="lobby-hero">
        <p className="eyebrow">User profile</p>
        <h1>{user?.displayName ?? user?.email ?? "User"}</h1>
        <p className="lede">
          {user?.email ?? userId}
          {user?.provider ? ` · ${user.provider}` : ""}
        </p>
      </section>

      {loading && <p className="admin-muted">Loading user…</p>}
      {error && (
        <p className="account-error" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && user && (
        <section className="admin-card" aria-label="Account details">
          <dl className="admin-details">
            <div>
              <dt>User ID</dt>
              <dd className="admin-mono">{user.id}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{user.email ?? "—"}</dd>
            </div>
            <div>
              <dt>Provider</dt>
              <dd>{user.provider ?? "—"}</dd>
            </div>
            <div>
              <dt>Registered</dt>
              <dd>{user.createdAt ? formatDateTimeFull(user.createdAt) : "—"}</dd>
            </div>
            <div>
              <dt>Email verified</dt>
              <dd>{user.emailConfirmedAt ? "Yes" : "No"}</dd>
            </div>
            <div>
              <dt>Last sign-in</dt>
              <dd>{user.lastSignInAt ? formatDateTimeFull(user.lastSignInAt) : "Never"}</dd>
            </div>
            <div>
              <dt>Last game activity</dt>
              <dd>{lastActivity ? formatDateTimeFull(lastActivity) : "No synced sessions"}</dd>
            </div>
            <div>
              <dt>Sync status</dt>
              <dd>{data?.progress ? "Progress synced" : "No cloud progress"}</dd>
            </div>
          </dl>
        </section>
      )}

      {!loading && !error && data && (
        <>
          <div className="admin-tabs" role="tablist" aria-label="User sections">
            {TABS.map((t) => (
              <button
                key={t.value}
                type="button"
                role="tab"
                aria-selected={tab === t.value}
                className={`admin-tab${tab === t.value ? " is-active" : ""}`}
                onClick={() => setTab(t.value)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === "overview" && (
            <div className="admin-panel">
              <div className="summary__stats">
                <div className="summary__stat">
                  <span>Sessions</span>
                  <strong>{totalSessions}</strong>
                </div>
                <div className="summary__stat">
                  <span>Practice time</span>
                  <strong>{formatDuration(totalDuration)}</strong>
                </div>
                <div className="summary__stat">
                  <span>Feedback events</span>
                  <strong>{data.feedbackCount}</strong>
                </div>
                <div className="summary__stat">
                  <span>Last activity</span>
                  <strong className="admin-stat-sm">
                    {lastActivity ? formatDateOnly(lastActivity) : "—"}
                  </strong>
                </div>
              </div>

              <section className="admin-card" aria-label="Performance by mode">
                <h2 className="progress-section__title">By game mode</h2>
                {data.modeStats.length === 0 ? (
                  <p className="admin-muted">
                    No synchronized sessions for this user yet. Sessions recorded only on a device
                    appear here after sign-in sync.
                  </p>
                ) : (
                  <ul className="progress-modes__list">
                    {data.modeStats.map((m) => {
                      const acc =
                        m.total_answered > 0
                          ? Math.round((m.total_correct / m.total_answered) * 100)
                          : null;
                      return (
                        <li key={m.game_mode} className="progress-modes__row">
                          <span className="progress-modes__name">{modeLabel(m.game_mode)}</span>
                          <span className="progress-modes__meta">
                            {m.session_count} session{m.session_count === 1 ? "" : "s"}
                            {m.best_score !== null ? ` · best ${Math.round(m.best_score)}` : ""}
                            {acc !== null ? ` · ${acc}%` : ""}
                            {` · ${formatDuration(m.total_duration_ms)}`}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}

          {tab === "progress" && (
            <div className="admin-panel">
              <AdminUserProgress progress={data.progress} />
            </div>
          )}

          {tab === "history" && userId && (
            <div className="admin-panel">
              <AdminUserHistory client={client} userId={userId} dispatch={dispatch} />
            </div>
          )}

          {tab === "feedback" && userId && (
            <div className="admin-panel">
              <AdminUserFeedback client={client} userId={userId} />
            </div>
          )}
        </>
      )}
    </main>
  );
}
