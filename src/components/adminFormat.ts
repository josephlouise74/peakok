import type { AdminSessionRow } from "../game/adminApi";
import type { GameSessionRecord } from "../game/history";
import { MODE_LABELS, END_REASON_LABELS } from "./historyFormat";

/** Admin-facing date/time/duration formatting. All display is in the
 *  browser's local timezone (Intl) — stored values are always UTC instants. */

export function formatDateTimeFull(ts: string | number | null | undefined): string {
  if (ts === null || ts === undefined) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(d);
}

export function formatDateOnly(ts: string | number | null | undefined): string {
  if (ts === null || ts === undefined) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(d);
}

export function formatTimeOnly(ts: string | number | null | undefined): string {
  if (ts === null || ts === undefined) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(d);
}

/** "35 sec" / "2 min 18 sec" / "1 hr 12 min" style durations. */
export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return "—";
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds} sec`;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return minutes > 0 ? `${hours} hr ${minutes} min` : `${hours} hr`;
  }
  return seconds > 0 ? `${minutes} min ${seconds} sec` : `${minutes} min`;
}

export function modeLabel(mode: string): string {
  return MODE_LABELS[mode as GameSessionRecord["gameMode"]] ?? mode;
}

export function endReasonLabel(reason: string | null | undefined): string {
  if (!reason) return "—";
  return END_REASON_LABELS[reason as keyof typeof END_REASON_LABELS] ?? reason;
}

export function statusLabel(status: string): string {
  return status === "completed" ? "Completed" : status === "abandoned" ? "Abandoned" : status;
}

export function deckLabelFor(session: { deck_id?: string | null; deckId?: string | null }): string {
  const deckId = session.deck_id ?? session.deckId ?? null;
  if (deckId === "mixed") return "Mixed decks";
  if (!deckId) return "—";
  const labels: Record<string, string> = {
    hiragana: "Hiragana",
    katakana: "Katakana",
    "kanji-n5": "Kanji N5",
    "vocab-opposites": "Opposite Words",
  };
  return labels[deckId] ?? deckId;
}

/* ------------------------- history grouping ------------------------- */

export interface MonthGroup {
  /** e.g. "December 2026" */
  month: string;
  /** sortable key YYYY-MM in local time */
  monthKey: string;
  days: DayGroup[];
}

export interface DayGroup {
  /** e.g. "December 14, 2026" */
  day: string;
  dayKey: string;
  sessions: AdminSessionRow[];
}

function localParts(ts: string | number): { y: number; m: number; d: number } {
  const date = new Date(ts);
  return { y: date.getFullYear(), m: date.getMonth(), d: date.getDate() };
}

function monthLabel(y: number, m: number): string {
  return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(
    new Date(y, m, 1),
  );
}

function dayLabel(y: number, m: number, d: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(y, m, d));
}

/** Group sessions (expected newest-first) into Year→Month→Date buckets in
 *  the browser's local timezone. Sessions with invalid timestamps land in an
 *  "Undated" bucket at the end rather than being silently dropped. */
export function groupSessionsByMonth(sessions: readonly AdminSessionRow[]): MonthGroup[] {
  const months = new Map<string, MonthGroup>();
  const undated: AdminSessionRow[] = [];

  const sorted = [...sessions].sort((a, b) => {
    const ta = Date.parse(a.started_at);
    const tb = Date.parse(b.started_at);
    if (Number.isNaN(ta) && Number.isNaN(tb)) return 0;
    if (Number.isNaN(ta)) return 1;
    if (Number.isNaN(tb)) return -1;
    return tb - ta || b.id.localeCompare(a.id);
  });

  for (const session of sorted) {
    const ts = Date.parse(session.started_at);
    if (Number.isNaN(ts)) {
      undated.push(session);
      continue;
    }
    const { y, m, d } = localParts(ts);
    const monthKey = `${y}-${String(m + 1).padStart(2, "0")}`;
    const dayKey = `${monthKey}-${String(d).padStart(2, "0")}`;

    let month = months.get(monthKey);
    if (!month) {
      month = { month: monthLabel(y, m), monthKey, days: [] };
      months.set(monthKey, month);
    }
    let day = month.days.find((g) => g.dayKey === dayKey);
    if (!day) {
      day = { day: dayLabel(y, m, d), dayKey, sessions: [] };
      month.days.push(day);
    }
    day.sessions.push(session);
  }

  const result = [...months.values()].sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  if (undated.length > 0) {
    result.push({
      month: "Undated",
      monthKey: "",
      days: [{ day: "Start time unavailable", dayKey: "", sessions: undated }],
    });
  }
  return result;
}
