import type { DeckId } from "../types";
import type { GameSessionRecord, SessionEndReason, SessionStatus } from "../game/history";
import { getDeck } from "../data/decks";
import { formatMs } from "../game/logic";

export const MODE_LABELS: Record<GameSessionRecord["gameMode"], string> = {
  speedrun: "Speedrun",
  survival: "Survival",
  flashcards: "Flashcards",
  typeRomaji: "Type the Romaji",
  multiplayer: "Multiplayer",
};

export const END_REASON_LABELS: Record<SessionEndReason, string> = {
  completed: "Completed",
  target_reached: "Target reached",
  out_of_lives: "Out of hearts",
  pool_exhausted: "Pool finished",
  timed_out: "Time ran out",
  gave_up: "Gave up",
  explicit_exit: "Exited early",
};

export function deckLabel(session: GameSessionRecord): string {
  if (session.deckId === "mixed") return "Mixed decks";
  if (session.deckId) return getDeck(session.deckId as DeckId).name;
  return "—";
}

export function statusLabel(status: SessionStatus): string {
  return status === "completed" ? "Completed" : "Abandoned";
}

export function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(ts));
}

export function formatDayHeading(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
}

export function sessionDuration(session: GameSessionRecord): string {
  return session.durationMs !== null ? formatMs(session.durationMs) : "—";
}

export function accuracyPercent(session: GameSessionRecord): number | null {
  if (session.accuracy === null) return null;
  return Math.round(session.accuracy * 100);
}

/** Group sessions (already newest-first) by local day for list rendering. */
export function groupSessionsByDay(
  sessions: readonly GameSessionRecord[],
): { day: string; sessions: GameSessionRecord[] }[] {
  const groups: { day: string; sessions: GameSessionRecord[] }[] = [];
  for (const session of sessions) {
    const day = formatDayHeading(session.startedAt);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.sessions.push(session);
    else groups.push({ day, sessions: [session] });
  }
  return groups;
}
