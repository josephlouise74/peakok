import type { SupabaseClient } from "@supabase/supabase-js";
import type { SaveData } from "../types";
import { sanitizeSaveData } from "./save";
import { mergeSaveData } from "./saveMerge";
import {
  loadHistory,
  markSessionSynced,
  mergeCloudSessions,
  type GameSessionRecord,
  type SessionItemFeedback,
} from "./history";

/**
 * Cloud sync for game history + progress (docs/PEAKOK_AUTH_AND_SYNC_ARCHITECTURE.md).
 *
 * - Sessions/feedback are append-only events: union-merge by idempotency
 *   keys (`client_session_id`, `client_feedback_id`) — safe to retry.
 * - `user_progress` uses server-managed `revision` optimistic concurrency;
 *   `client_updated_at` is diagnostic only, never decides conflicts.
 * - The `syncedAt == null` flag on local sessions IS the retry queue —
 *   gameplay is never blocked on sync.
 */

const PAGE_SIZE = 500;

interface SessionRow {
  id: string;
  client_session_id: string;
  user_id: string;
  game_mode: string;
  deck_id: string | null;
  variant: string;
  status: string;
  config: unknown;
  result: unknown;
  score: number | null;
  answered_count: number;
  correct_count: number;
  best_combo: number | null;
  questions_total: number | null;
  lives_remaining: number | null;
  duration_ms: number | null;
  started_at: string;
  ended_at: string | null;
  app_version: string | null;
}

interface FeedbackRow {
  id: string;
  session_id: string;
  client_feedback_id: string;
  feedback_kind: string;
  item_id: string;
  item_label: string;
  origin_deck_id: string | null;
  question_kind: string | null;
  question_index: number;
  chosen: string | null;
  correct_answer: string | null;
  response_ms: number | null;
  occurred_at: string;
  snapshot: unknown;
}

function sessionToRow(session: GameSessionRecord, userId: string) {
  return {
    client_session_id: session.sessionId,
    user_id: userId,
    game_mode: session.gameMode,
    deck_id: session.deckId,
    variant: session.variant,
    status: session.status,
    config: session.config,
    // endReason lives inside the result payload (no dedicated column)
    result: { ...session.result, endReason: session.endReason },
    score: session.score,
    answered_count: session.answeredCount,
    correct_count: session.correctCount,
    best_combo: session.bestCombo,
    questions_total: session.questionsTotal,
    lives_remaining: session.livesRemaining,
    duration_ms: session.durationMs,
    started_at: new Date(session.startedAt).toISOString(),
    ended_at: session.endedAt !== null ? new Date(session.endedAt).toISOString() : null,
    app_version: session.appVersion,
  };
}

function feedbackToRow(fb: SessionItemFeedback, sessionRowId: string, userId: string) {
  return {
    session_id: sessionRowId,
    user_id: userId,
    client_feedback_id: fb.id,
    feedback_kind: fb.kind,
    item_id: fb.itemId,
    item_label: fb.itemLabel,
    origin_deck_id: fb.originDeckId ?? null,
    question_kind: fb.questionKind ?? null,
    question_index: fb.questionIndex,
    chosen: fb.chosen,
    correct_answer: fb.correctAnswer,
    response_ms: fb.responseMs,
    occurred_at: new Date(fb.occurredAt).toISOString(),
    snapshot: fb.snapshot,
  };
}

function rowToSession(row: SessionRow, feedback: SessionItemFeedback[]): GameSessionRecord {
  const result = (row.result ?? {}) as Record<string, unknown>;
  const { endReason, ...rest } = result;
  return {
    sessionId: row.client_session_id,
    status: row.status as GameSessionRecord["status"],
    endReason: (endReason as GameSessionRecord["endReason"]) ?? null,
    gameMode: row.game_mode as GameSessionRecord["gameMode"],
    deckId: row.deck_id as GameSessionRecord["deckId"],
    variant: row.variant,
    config: (row.config ?? {}) as GameSessionRecord["config"],
    result: rest as GameSessionRecord["result"],
    score: row.score,
    answeredCount: row.answered_count,
    correctCount: row.correct_count,
    incorrectCount: Math.max(0, row.answered_count - row.correct_count),
    accuracy: row.answered_count > 0 ? row.correct_count / row.answered_count : null,
    bestCombo: row.best_combo,
    questionsTotal: row.questions_total,
    livesRemaining: row.lives_remaining,
    durationMs: row.duration_ms,
    startedAt: Date.parse(row.started_at),
    endedAt: row.ended_at !== null ? Date.parse(row.ended_at) : null,
    feedback,
    syncedAt: Date.now(),
    cloudSessionId: row.id,
    appVersion: row.app_version,
  };
}

function rowToFeedback(row: FeedbackRow): SessionItemFeedback {
  return {
    id: row.client_feedback_id,
    kind: row.feedback_kind as SessionItemFeedback["kind"],
    itemId: row.item_id,
    itemLabel: row.item_label,
    originDeckId: (row.origin_deck_id as SessionItemFeedback["originDeckId"]) ?? undefined,
    questionKind: (row.question_kind as SessionItemFeedback["questionKind"]) ?? null,
    questionIndex: row.question_index,
    chosen: row.chosen,
    correctAnswer: row.correct_answer,
    responseMs: row.response_ms,
    occurredAt: Date.parse(row.occurred_at),
    snapshot: (row.snapshot ?? {}) as SessionItemFeedback["snapshot"],
  };
}

/** Upload local sessions whose `syncedAt` is null. Idempotent via
 *  (user_id, client_session_id) + (session_id, client_feedback_id). */
export async function uploadPendingSessions(
  client: SupabaseClient,
  userId: string,
): Promise<number> {
  const pending = loadHistory().filter((s) => s.syncedAt === null);
  if (pending.length === 0) return 0;

  for (const session of pending) {
    const { data: upserted, error } = await client
      .from("game_sessions")
      .upsert(sessionToRow(session, userId), {
        onConflict: "user_id,client_session_id",
      })
      .select("id");
    if (error || !upserted || upserted.length === 0) {
      // leave syncedAt null — retried on the next sync pass
      continue;
    }
    const rowId = (upserted[0] as { id: string }).id;

    let feedbackOk = true;
    if (session.feedback.length > 0) {
      const rows = session.feedback.map((fb) => feedbackToRow(fb, rowId, userId));
      const { error: fbError } = await client
        .from("session_item_feedback")
        .upsert(rows, { onConflict: "session_id,client_feedback_id", ignoreDuplicates: true });
      // Decision H: a session is only "synced" once its feedback is confirmed
      // in cloud storage — leave syncedAt null so the whole pass retries
      // (session upsert is idempotent via the unique key).
      feedbackOk = !fbError;
    }
    if (feedbackOk) markSessionSynced(session.sessionId, rowId);
  }
  return pending.length;
}

/** Pull cloud sessions + feedback into the local store (union merge). */
export async function pullCloudHistory(client: SupabaseClient, userId: string): Promise<number> {
  const rows: SessionRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await client
      .from("game_sessions")
      .select("*")
      .eq("user_id", userId)
      .order("started_at", { ascending: false })
      .range(from, from + PAGE_SIZE - 1);
    if (error) return 0;
    rows.push(...((data ?? []) as SessionRow[]));
    if (!data || data.length < PAGE_SIZE) break;
  }
  if (rows.length === 0) return 0;

  const feedbackBySession = new Map<string, SessionItemFeedback[]>();
  const ids = rows.map((r) => r.id);
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const { data, error } = await client
      .from("session_item_feedback")
      .select("*")
      .eq("user_id", userId)
      .in("session_id", chunk);
    if (error) continue;
    for (const row of (data ?? []) as FeedbackRow[]) {
      const list = feedbackBySession.get(row.session_id) ?? [];
      list.push(rowToFeedback(row));
      feedbackBySession.set(row.session_id, list);
    }
  }

  const sessions = rows.map((row) => rowToSession(row, feedbackBySession.get(row.id) ?? []));
  mergeCloudSessions(sessions);
  return sessions.length;
}

interface ProgressRow {
  user_id: string;
  data: unknown;
  data_version: number;
  revision: number;
  client_updated_at: string | null;
}

/**
 * Sync `user_progress` with revision-based optimistic concurrency.
 * Returns the merged SaveData that should become the live local save.
 */
export async function syncProgress(
  client: SupabaseClient,
  userId: string,
  localSave: SaveData,
): Promise<SaveData | null> {
  const { data: existing, error: fetchError } = await client
    .from("user_progress")
    .select("user_id, data, data_version, revision, client_updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (fetchError) return null;

  const row = existing as ProgressRow | null;

  if (!row) {
    const merged = mergeSaveData(localSave, sanitizeSaveData({}), "a");
    const { error } = await client.from("user_progress").insert({
      user_id: userId,
      data: merged,
      data_version: 1,
      client_updated_at: new Date().toISOString(),
    });
    return error ? null : merged;
  }

  const remoteSave = sanitizeSaveData(row.data);
  const merged = mergeSaveData(localSave, remoteSave, "a");

  // optimistic concurrency: only write if revision unchanged; retry once
  // against a fresh read if another device won the race
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const baseRevision = attempt === 0 ? row.revision : await refetchRevision(client, userId);
    if (baseRevision === null) return merged;
    const { data: updated, error } = await client
      .from("user_progress")
      .update({
        data: merged,
        data_version: 1,
        revision: baseRevision + 1, // server-managed counter, guarded by eq(revision)
        client_updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("revision", baseRevision)
      .select("revision");
    if (!error && updated && updated.length > 0) return merged;
    if (error) return merged; // merge result is still valid locally; retry next sync
  }
  return merged;
}

async function refetchRevision(client: SupabaseClient, userId: string): Promise<number | null> {
  const { data } = await client
    .from("user_progress")
    .select("revision")
    .eq("user_id", userId)
    .maybeSingle();
  return (data as { revision: number } | null)?.revision ?? null;
}

export interface SyncResult {
  uploaded: number;
  pulled: number;
  progressMerged: boolean;
}

/** Full sync pass — pull cloud → upload pending → merge progress.
 *  Never throws; failures leave local state untouched. */
export async function runSync(
  client: SupabaseClient,
  userId: string,
  localSave: SaveData,
  onProgressMerged?: (save: SaveData) => void,
): Promise<SyncResult> {
  const result: SyncResult = { uploaded: 0, pulled: 0, progressMerged: false };
  try {
    result.pulled = await pullCloudHistory(client, userId);
  } catch {
    // offline / paused project — continue with upload attempt anyway
  }
  try {
    result.uploaded = await uploadPendingSessions(client, userId);
  } catch {
    // leave syncedAt null for next pass
  }
  try {
    const merged = await syncProgress(client, userId, localSave);
    if (merged !== null) {
      result.progressMerged = true;
      onProgressMerged?.(merged);
    }
  } catch {
    // progress sync is best-effort
  }
  return result;
}
