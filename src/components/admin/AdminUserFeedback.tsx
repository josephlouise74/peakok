"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { adminUserFeedback, type AdminFeedbackRow } from "../../game/adminApi";
import { formatDateTimeFull, formatDuration } from "../adminFormat";

interface AdminUserFeedbackProps {
  client: SupabaseClient;
  userId: string;
}

const KIND_OPTIONS = [
  { value: "", label: "All feedback" },
  { value: "incorrect_answer", label: "Incorrect answers" },
  { value: "timeout", label: "Timeouts" },
  { value: "self_grade_again", label: "Self-grade: Again" },
] as const;

const KIND_LABELS: Record<string, string> = {
  incorrect_answer: "Incorrect answer",
  timeout: "Timeout",
  self_grade_again: "Self-grade Again",
};

const PAGE_SIZE = 50;

export function AdminUserFeedback({ client, userId }: AdminUserFeedbackProps) {
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<AdminFeedbackRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const applyKind = (next: string) => {
    setKind(next);
    setPage(1);
    setLoading(true);
    setError(null);
  };

  useEffect(() => {
    const id = ++requestId.current;
    let alive = true;
    adminUserFeedback(client, {
      userId,
      page,
      pageSize: PAGE_SIZE,
      kind: kind || null,
    }).then((res) => {
      if (!alive || id !== requestId.current) return;
      if (res.error || !res.data) {
        setError(res.error ?? "Failed to load feedback.");
        setRows([]);
        setTotal(0);
      } else {
        setRows(res.data.feedback);
        setTotal(res.data.total);
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [client, userId, page, kind]);

  const goToPage = (next: number) => {
    setLoading(true);
    setError(null);
    setPage(next);
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <section className="admin-card" aria-label="Mistakes and feedback">
      <h2 className="progress-section__title">Mistakes &amp; feedback</h2>
      <p className="admin-muted">
        Negative learning events only — incorrect answers, timeouts, and flashcard self-grades are
        distinct kinds and are never merged.
      </p>

      <div className="admin-filters">
        <select
          className="admin-select"
          value={kind}
          onChange={(e) => applyKind(e.target.value)}
          aria-label="Filter feedback kind"
        >
          {KIND_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <p className="account-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="admin-muted">Loading feedback…</p>}
      {!loading && rows.length === 0 && (
        <p className="admin-muted">No feedback recorded{kind ? " for this filter" : ""}.</p>
      )}

      {!loading && rows.length > 0 && (
        <ul className="admin-list">
          {rows.map((fb) => (
            <li key={fb.id} className="admin-feedback-row">
              <div className="admin-feedback-row__head">
                <span className={`admin-badge admin-badge--${fb.feedback_kind}`}>
                  {KIND_LABELS[fb.feedback_kind] ?? fb.feedback_kind}
                </span>
                <span className="admin-row__title">
                  {fb.item_label} <span className="admin-sub">{fb.item_id}</span>
                </span>
                <span className="admin-muted">{formatDateTimeFull(fb.occurred_at)}</span>
              </div>
              <div className="admin-feedback-row__meta">
                {fb.question_kind ? `${fb.question_kind} · ` : ""}
                question #{fb.question_index + 1}
                {fb.chosen !== null ? ` · chose “${fb.chosen}”` : ""}
                {fb.correct_answer !== null ? ` · answer “${fb.correct_answer}”` : ""}
                {fb.response_ms !== null ? ` · ${formatDuration(fb.response_ms)} to answer` : ""}
                {fb.origin_deck_id ? ` · deck ${fb.origin_deck_id}` : ""}
              </div>
            </li>
          ))}
        </ul>
      )}

      {total > PAGE_SIZE && (
        <div className="admin-pager">
          <span className="admin-muted">
            {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
          </span>
          <div className="admin-pager__buttons">
            <button
              type="button"
              className="btn-secondary tactile"
              disabled={page <= 1 || loading}
              onClick={() => goToPage(Math.max(1, page - 1))}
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
            >
              Next <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
