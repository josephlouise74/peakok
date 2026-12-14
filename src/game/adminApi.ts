import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Typed client for the `admin-api` Edge Function. Every call carries the
 * caller's JWT automatically (supabase-js attaches the session); the function
 * re-verifies identity + admin_users server-side. The service-role key never
 * reaches the browser.
 */

export interface AdminOverviewStats {
  total_users: number;
  total_sessions: number;
  total_feedback: number;
  total_duration_ms: number;
  total_progress_rows: number;
}

export interface AdminRecentUser {
  id: string;
  email: string | null;
  display_name: string | null;
  provider: string | null;
  created_at: string;
  last_sign_in_at: string | null;
}

export interface AdminRecentSession {
  id: string;
  user_id: string;
  game_mode: string;
  deck_id: string | null;
  variant: string;
  status: string;
  score: number | null;
  answered_count: number;
  correct_count: number;
  duration_ms: number | null;
  started_at: string;
  ended_at: string | null;
}

export interface AdminUserSummary {
  id: string;
  email: string | null;
  display_name: string | null;
  avatar_url: string | null;
  provider: string | null;
  email_confirmed_at: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  session_count: number;
  completed_count: number;
  total_duration_ms: number;
  last_session_at: string | null;
  progress_synced: boolean;
  total_count?: number;
}

export interface AdminModeStat {
  game_mode: string;
  session_count: number;
  completed_count: number;
  abandoned_count: number;
  total_duration_ms: number;
  total_answered: number;
  total_correct: number;
  avg_score: number | null;
  best_score: number | null;
  last_session_at: string | null;
}

export interface AdminProgressRow {
  data: unknown;
  data_version: number;
  revision: number;
  updated_at: string;
  client_updated_at: string | null;
}

export interface AdminUserAuthInfo {
  id: string;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  provider: string | null;
  emailConfirmedAt: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
}

export interface AdminUserOverview {
  userId: string;
  user: AdminUserAuthInfo | null;
  modeStats: AdminModeStat[];
  progress: AdminProgressRow | null;
  feedbackCount: number;
}

export interface AdminSessionRow {
  id: string;
  client_session_id: string;
  user_id?: string;
  game_mode: string;
  deck_id: string | null;
  variant: string;
  status: string;
  config: Record<string, unknown>;
  result: Record<string, unknown>;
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
  created_at: string;
}

export interface AdminFeedbackRow {
  id: string;
  session_id: string;
  user_id: string;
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
  snapshot: Record<string, unknown>;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type AdminUserSort =
  | "created_desc"
  | "created_asc"
  | "last_signin_desc"
  | "sessions_desc"
  | "duration_desc"
  | "activity_desc";

export type AdminSessionSort = "started_desc" | "started_asc" | "duration_desc" | "score_desc";

export interface ListUsersParams {
  page: number;
  pageSize: number;
  search?: string;
  provider?: string | null;
  sort: AdminUserSort;
}

export interface UserSessionsParams {
  userId: string;
  page: number;
  pageSize: number;
  sort: AdminSessionSort;
  gameMode?: string | null;
  deckId?: string | null;
  status?: string | null;
  from?: string | null;
  to?: string | null;
}

export interface UserFeedbackParams {
  userId: string;
  page: number;
  pageSize: number;
  kind?: string | null;
  itemId?: string | null;
}

export interface AdminResult<T> {
  data: T | null;
  error: string | null;
}

async function call<T>(
  client: SupabaseClient,
  body: Record<string, unknown>,
): Promise<AdminResult<T>> {
  try {
    const { data, error } = await client.functions.invoke("admin-api", { body });
    if (error) {
      // functions.invoke wraps non-2xx in FunctionsHttpError; surface the
      // server's message when available.
      let message = error.message ?? "Request failed.";
      const ctx = (error as { context?: Response }).context;
      if (ctx) {
        try {
          const parsed = (await ctx.json()) as { error?: string };
          if (parsed?.error) message = parsed.error;
        } catch {
          // keep generic message
        }
      }
      return { data: null, error: message };
    }
    return { data: data as T, error: null };
  } catch {
    return { data: null, error: "Could not reach the admin service." };
  }
}

export function adminOverview(client: SupabaseClient) {
  return call<{
    stats: AdminOverviewStats | null;
    recentUsers: AdminRecentUser[];
    recentSessions: AdminRecentSession[];
  }>(client, { action: "overview" });
}

export function adminListUsers(client: SupabaseClient, params: ListUsersParams) {
  return call<{ users: AdminUserSummary[]; total: number; page: number; pageSize: number }>(
    client,
    {
      action: "list_users",
      page: params.page,
      pageSize: params.pageSize,
      search: params.search ?? null,
      provider: params.provider ?? null,
      sort: params.sort,
    },
  );
}

export function adminUserOverview(client: SupabaseClient, userId: string) {
  return call<AdminUserOverview>(client, { action: "user_overview", userId });
}

export function adminUserSessions(client: SupabaseClient, params: UserSessionsParams) {
  return call<{ sessions: AdminSessionRow[]; total: number; page: number; pageSize: number }>(
    client,
    {
      action: "user_sessions",
      userId: params.userId,
      page: params.page,
      pageSize: params.pageSize,
      sort: params.sort,
      gameMode: params.gameMode ?? null,
      deckId: params.deckId ?? null,
      status: params.status ?? null,
      from: params.from ?? null,
      to: params.to ?? null,
    },
  );
}

export function adminSessionDetail(client: SupabaseClient, userId: string, sessionId: string) {
  return call<{ session: AdminSessionRow; feedback: AdminFeedbackRow[] }>(client, {
    action: "session_detail",
    userId,
    sessionId,
  });
}

export function adminUserFeedback(client: SupabaseClient, params: UserFeedbackParams) {
  return call<{ feedback: AdminFeedbackRow[]; total: number; page: number; pageSize: number }>(
    client,
    {
      action: "user_feedback",
      userId: params.userId,
      page: params.page,
      pageSize: params.pageSize,
      kind: params.kind ?? null,
      itemId: params.itemId ?? null,
    },
  );
}
