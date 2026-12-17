"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowLeft, ChevronRight, Users } from "lucide-react";
import type { AppAction } from "../../types";
import {
  adminOverview,
  type AdminOverviewStats,
  type AdminRecentSession,
  type AdminRecentUser,
} from "../../game/adminApi";
import { formatDateTimeFull, formatDuration, modeLabel, statusLabel } from "../adminFormat";
import { AdminUsersTable } from "./AdminUsersTable";

interface AdminDashboardProps {
  dispatch: (action: AppAction) => void;
  client: SupabaseClient;
}

type Tab = "overview" | "users";

export function AdminDashboard({ dispatch, client }: AdminDashboardProps) {
  const [tab, setTab] = useState<Tab>("overview");
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [recentUsers, setRecentUsers] = useState<AdminRecentUser[]>([]);
  const [recentSessions, setRecentSessions] = useState<AdminRecentSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    adminOverview(client).then((res) => {
      if (!alive) return;
      if (res.error || !res.data) {
        setError(res.error ?? "Failed to load dashboard.");
      } else {
        setStats(res.data.stats);
        setRecentUsers(res.data.recentUsers);
        setRecentSessions(res.data.recentSessions);
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [client]);

  return (
    <main className="screen admin-screen">
      <button
        type="button"
        className="btn-secondary tactile admin-back"
        onClick={() => dispatch({ type: "exitToLobby" })}
      >
        <ArrowLeft size={16} aria-hidden="true" /> Back to Osup
      </button>

      <section className="lobby-hero">
        <p className="eyebrow">Administration</p>
        <h1>Admin dashboard</h1>
        <p className="lede">Registered users, learning progress, and game history.</p>
      </section>

      <div className="admin-tabs" role="tablist" aria-label="Admin sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "overview"}
          className={`admin-tab${tab === "overview" ? " is-active" : ""}`}
          onClick={() => setTab("overview")}
        >
          Overview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "users"}
          className={`admin-tab${tab === "users" ? " is-active" : ""}`}
          onClick={() => setTab("users")}
        >
          Users
        </button>
      </div>

      {tab === "overview" && (
        <div className="admin-panel">
          {loading && <p className="admin-muted">Loading overview…</p>}
          {error && (
            <p className="account-error" role="alert">
              {error}
            </p>
          )}
          {!loading && !error && stats && (
            <>
              <div className="summary__stats">
                <div className="summary__stat">
                  <span>Registered users</span>
                  <strong>{stats.total_users}</strong>
                </div>
                <div className="summary__stat">
                  <span>Game sessions</span>
                  <strong>{stats.total_sessions}</strong>
                </div>
                <div className="summary__stat">
                  <span>Feedback events</span>
                  <strong>{stats.total_feedback}</strong>
                </div>
                <div className="summary__stat">
                  <span>Practice time</span>
                  <strong>{formatDuration(stats.total_duration_ms)}</strong>
                </div>
                <div className="summary__stat">
                  <span>Progress records</span>
                  <strong>{stats.total_progress_rows}</strong>
                </div>
              </div>

              <div className="admin-grid-2">
                <section className="admin-card" aria-label="Recently registered users">
                  <h2 className="progress-section__title">Recently registered</h2>
                  {recentUsers.length === 0 ? (
                    <p className="admin-muted">No users yet.</p>
                  ) : (
                    <ul className="admin-list">
                      {recentUsers.map((u) => (
                        <li key={u.id}>
                          <button
                            type="button"
                            className="admin-row"
                            onClick={() => dispatch({ type: "openAdminUser", userId: u.id })}
                          >
                            <span className="admin-row__main">
                              <span className="admin-row__title">
                                {u.display_name ?? u.email ?? u.id.slice(0, 8)}
                              </span>
                              <span className="admin-row__meta">
                                {u.email ?? "no email"} · {u.provider ?? "unknown"} · joined{" "}
                                {formatDateTimeFull(u.created_at)}
                              </span>
                            </span>
                            <ChevronRight size={16} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="admin-card" aria-label="Recent game sessions">
                  <h2 className="progress-section__title">Recent sessions</h2>
                  {recentSessions.length === 0 ? (
                    <p className="admin-muted">No synchronized sessions yet.</p>
                  ) : (
                    <ul className="admin-list">
                      {recentSessions.map((s) => (
                        <li key={s.id}>
                          <button
                            type="button"
                            className="admin-row"
                            onClick={() =>
                              dispatch({
                                type: "openAdminSession",
                                userId: s.user_id,
                                sessionId: s.id,
                              })
                            }
                          >
                            <span className="admin-row__main">
                              <span className="admin-row__title">
                                {modeLabel(s.game_mode)} · {statusLabel(s.status)}
                              </span>
                              <span className="admin-row__meta">
                                {formatDateTimeFull(s.started_at)} · {formatDuration(s.duration_ms)}
                              </span>
                            </span>
                            <ChevronRight size={16} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      )}

      {tab === "users" && (
        <div className="admin-panel">
          <AdminUsersTable
            client={client}
            onSelectUser={(userId) => dispatch({ type: "openAdminUser", userId })}
          />
        </div>
      )}

      <p className="lobby-hint admin-hint">
        <Users size={14} aria-hidden="true" /> Admin access is verified server-side for every
        request.
      </p>
    </main>
  );
}
