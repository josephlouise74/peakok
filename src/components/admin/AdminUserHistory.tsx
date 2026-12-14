"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { AppAction } from "../../types";
import {
  adminUserSessions,
  type AdminSessionRow,
  type AdminSessionSort,
} from "../../game/adminApi";
import {
  deckLabelFor,
  endReasonLabel,
  formatDateTimeFull,
  formatDuration,
  formatTimeOnly,
  groupSessionsByMonth,
  modeLabel,
  statusLabel,
} from "../adminFormat";

interface AdminUserHistoryProps {
  client: SupabaseClient;
  userId: string;
  dispatch: (action: AppAction) => void;
}

const MODE_OPTIONS = ["speedrun", "survival", "flashcards", "typeRomaji"] as const;
const STATUS_OPTIONS = ["completed", "abandoned"] as const;
const SORT_OPTIONS: { value: AdminSessionSort; label: string }[] = [
  { value: "started_desc", label: "Newest first" },
  { value: "started_asc", label: "Oldest first" },
  { value: "duration_desc", label: "Longest first" },
  { value: "score_desc", label: "Highest score" },
];
const PAGE_SIZES = [25, 50] as const;

export function AdminUserHistory({ client, userId, dispatch }: AdminUserHistoryProps) {
  const [gameMode, setGameMode] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState<AdminSessionSort>("started_desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);
  const [sessions, setSessions] = useState<AdminSessionRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  // filter changes reset to page 1 and mark the list as loading; these run in
  // event handlers, never synchronously in an effect
  const applyFilters = (next: {
    gameMode?: string;
    status?: string;
    sort?: AdminSessionSort;
    pageSize?: number;
  }) => {
    if (next.gameMode !== undefined) setGameMode(next.gameMode);
    if (next.status !== undefined) setStatus(next.status);
    if (next.sort !== undefined) setSort(next.sort);
    if (next.pageSize !== undefined) setPageSize(next.pageSize);
    setPage(1);
    setLoading(true);
    setError(null);
  };

  useEffect(() => {
    const id = ++requestId.current;
    let alive = true;
    adminUserSessions(client, {
      userId,
      page,
      pageSize,
      sort,
      gameMode: gameMode || null,
      status: status || null,
    }).then((res) => {
      if (!alive || id !== requestId.current) return;
      if (res.error || !res.data) {
        setError(res.error ?? "Failed to load sessions.");
        setSessions([]);
        setTotal(0);
      } else {
        setSessions(res.data.sessions);
        setTotal(res.data.total);
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [client, userId, page, pageSize, sort, gameMode, status]);

  const goToPage = (next: number) => {
    setLoading(true);
    setError(null);
    setPage(next);
  };

  const groups = groupSessionsByMonth(sessions);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <section className="admin-card" aria-label="Game history">
      <div className="admin-filters">
        <select
          className="admin-select"
          value={gameMode}
          onChange={(e) => applyFilters({ gameMode: e.target.value })}
          aria-label="Filter by game mode"
        >
          <option value="">All modes</option>
          {MODE_OPTIONS.map((m) => (
            <option key={m} value={m}>
              {modeLabel(m)}
            </option>
          ))}
        </select>
        <select
          className="admin-select"
          value={status}
          onChange={(e) => applyFilters({ status: e.target.value })}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {statusLabel(s)}
            </option>
          ))}
        </select>
        <select
          className="admin-select"
          value={sort}
          onChange={(e) => applyFilters({ sort: e.target.value as AdminSessionSort })}
          aria-label="Sort sessions"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          className="admin-select admin-select--size"
          value={pageSize}
          onChange={(e) => applyFilters({ pageSize: Number(e.target.value) })}
          aria-label="Sessions per page"
        >
          {PAGE_SIZES.map((s) => (
            <option key={s} value={s}>
              {s} / page
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p className="account-error" role="alert">
          {error}
        </p>
      )}

      {loading && <p className="admin-muted">Loading sessions…</p>}

      {!loading && sessions.length === 0 && (
        <p className="admin-muted">
          {gameMode || status ? "No sessions match the filters." : "No synchronized sessions."}
        </p>
      )}

      {!loading &&
        groups.map((month) => (
          <section
            key={month.monthKey || "undated"}
            className="admin-month"
            aria-label={month.month}
          >
            <h3 className="admin-month__title">{month.month}</h3>
            {month.days.map((day) => (
              <div key={day.dayKey || "undated-day"} className="admin-day">
                <h4 className="admin-day__title">{day.day}</h4>
                <ul className="history-list">
                  {day.sessions.map((s) => {
                    const started = Date.parse(s.started_at);
                    const hasStart = !Number.isNaN(started);
                    return (
                      <li key={s.id}>
                        <button
                          type="button"
                          className="history-row"
                          onClick={() =>
                            dispatch({
                              type: "openAdminSession",
                              userId,
                              sessionId: s.id,
                            })
                          }
                        >
                          <span className="history-row__main">
                            <span className="history-row__title">
                              {hasStart ? formatTimeOnly(s.started_at) : "Start unavailable"} ·{" "}
                              {modeLabel(s.game_mode)} · {deckLabelFor(s)}
                            </span>
                            <span className="history-row__meta">
                              {hasStart
                                ? formatDateTimeFull(s.started_at)
                                : "Recorded " + formatDateTimeFull(s.created_at)}{" "}
                              · {formatDuration(s.duration_ms)}
                              {s.ended_at ? ` · ended ${formatTimeOnly(s.ended_at)}` : ""} ·{" "}
                              {statusLabel(s.status)}
                              {endReasonLabel(
                                (s.result as { endReason?: string }).endReason ?? null,
                              ) !== "—"
                                ? ` · ${endReasonLabel((s.result as { endReason?: string }).endReason ?? null)}`
                                : ""}
                            </span>
                          </span>
                          <span className="history-row__stats">
                            {s.game_mode === "typeRomaji" ? (
                              <span>
                                {s.answered_count}/{s.questions_total ?? "?"}
                              </span>
                            ) : (
                              <span>
                                {s.correct_count}/{s.answered_count}
                              </span>
                            )}
                            {s.score !== null && s.score > 0 && (
                              <span>{Math.round(s.score).toLocaleString()} pts</span>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        ))}

      <div className="admin-pager">
        <span className="admin-muted">
          {total === 0
            ? "0 sessions"
            : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}`}
        </span>
        <div className="admin-pager__buttons">
          <button
            type="button"
            className="btn-secondary tactile"
            disabled={page <= 1 || loading}
            onClick={() => goToPage(Math.max(1, page - 1))}
            aria-label="Previous page"
          >
            <ChevronLeft size={16} aria-hidden="true" /> Prev
          </button>
          <span className="admin-muted">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="btn-secondary tactile"
            disabled={page >= totalPages || loading}
            onClick={() => goToPage(page + 1)}
            aria-label="Next page"
          >
            Next <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
